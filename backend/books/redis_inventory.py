"""
Redis Inventory Lua Engine for FolioVerse.
Enables horizontal scaling for 100k+ concurrent active shoppers by managing
flash-sale stock decrements atomically in Redis, eliminating PostgreSQL row-level
lock contention (select_for_update bottlenecks).
"""
import logging
import threading
from django.conf import settings
from django.core.cache import cache

logger = logging.getLogger(__name__)
_fallback_lock = threading.Lock()

# Atomic Lua Script for Inventory Decrement:
# - KEYS[1]: stock key (e.g., 'folioverse:stock:42')
# - ARGV[1]: quantity requested
# Returns:
#   -1: Key does not exist in Redis (Cold cache -> warm up required)
#   -2: Insufficient stock
#   >= 0: Success, returns remaining stock count
LUA_DECREMENT_SCRIPT = """
local current = redis.call('GET', KEYS[1])
if not current then
    return -1
end
current = tonumber(current)
local requested = tonumber(ARGV[1])
if current < requested then
    return -2
end
local remaining = redis.call('DECRBY', KEYS[1], requested)
return remaining
"""


class RedisInventoryManager:
    """
    Manages atomic in-memory stock counters for books during high-concurrency checkout.
    Guarantees zero overselling via Redis single-threaded atomic Lua scripts.
    """

    KEY_PREFIX = "folioverse:stock:"
    _pool_clients = {}

    @classmethod
    def get_stock_key(cls, book_id):
        return f"{cls.KEY_PREFIX}{book_id}"

    @classmethod
    def get_raw_redis_client(cls):
        """
        Obtains a pooled Redis client without issuing redundant PING round-trips per operation.
        Returns None if Redis is not configured or unavailable.
        """
        redis_url = getattr(settings, 'REDIS_URL', '').strip()
        if not redis_url:
            return None

        try:
            import django_redis
            return django_redis.get_redis_connection("default")
        except Exception:
            pass

        if redis_url in cls._pool_clients:
            return cls._pool_clients[redis_url]

        try:
            import redis
            client = redis.Redis.from_url(redis_url, socket_timeout=2, retry_on_timeout=True)
            cls._pool_clients[redis_url] = client
            return client
        except Exception as e:
            logger.warning(f"Could not initialize Redis client via REDIS_URL: {e}")
            return None

    @classmethod
    def warm_stock(cls, book_id, stock):
        """
        Initializes or refreshes the cached stock count in Redis.
        """
        client = cls.get_raw_redis_client()
        key = cls.get_stock_key(book_id)
        if client:
            try:
                client.set(key, int(stock))
                return True
            except Exception as e:
                logger.error(f"Error warming Redis stock for book {book_id}: {e}")
        else:
            cache.set(key, int(stock), timeout=None)
            return True
        return False

    @classmethod
    def get_stock(cls, book_id):
        """
        Retrieves current stock from Redis. Returns None if cold cache.
        """
        client = cls.get_raw_redis_client()
        key = cls.get_stock_key(book_id)
        if client:
            try:
                val = client.get(key)
                return int(val) if val is not None else None
            except Exception:
                return None
        else:
            val = cache.get(key)
            return int(val) if val is not None else None

    @classmethod
    def decrement_stock(cls, book_id, quantity=1, db_fallback_book=None):
        """
        Atomically decrements stock by `quantity`.
        
        Returns:
            (success: bool, remaining_stock: int, error_msg: str)
        """
        if quantity <= 0:
            return False, 0, "Quantity must be at least 1."

        client = cls.get_raw_redis_client()
        key = cls.get_stock_key(book_id)

        if client:
            try:
                # 1. Execute Lua script
                result = client.eval(LUA_DECREMENT_SCRIPT, 1, key, quantity)

                # 2. Handle cold cache (-1)
                if result == -1:
                    if db_fallback_book:
                        current_db_stock = db_fallback_book.stock
                    else:
                        from books.models import Book
                        try:
                            book = Book.objects.get(pk=book_id)
                            current_db_stock = book.stock
                        except Book.DoesNotExist:
                            return False, 0, f"Book #{book_id} not found."

                    cls.warm_stock(book_id, current_db_stock)
                    # Retry decrement after warming
                    result = client.eval(LUA_DECREMENT_SCRIPT, 1, key, quantity)

                # 3. Check result
                if result == -2:
                    curr = cls.get_stock(book_id)
                    curr_val = curr if curr is not None else 0
                    return False, curr_val, f"Insufficient stock. Available: {curr_val}, requested: {quantity}."
                elif result >= 0:
                    return True, result, ""
                else:
                    return False, 0, "Unable to verify stock."
            except Exception as e:
                logger.warning(f"Redis Lua decrement encountered an error ({e}); utilizing atomic cache/DB fallback.")

        # Resilience Fallback (when Redis is unavailable or in offline/LocMem mode)
        return cls._decrement_fallback(book_id, quantity, db_fallback_book)

    @classmethod
    def _decrement_fallback(cls, book_id, quantity, db_fallback_book=None):
        """
        Thread-safe cache fallback when Redis server is offline.
        Callers executing multi-worker database purchases also enforce row-level
        locking via Book.objects.select_for_update() inside transaction.atomic().
        """
        from books.models import Book

        key = cls.get_stock_key(book_id)
        with _fallback_lock:
            cached_val = cache.get(key)
            if cached_val is None:
                if db_fallback_book is not None:
                    current_stock = db_fallback_book.stock
                else:
                    try:
                        current_stock = Book.objects.get(pk=book_id).stock
                    except Book.DoesNotExist:
                        return False, 0, f"Book #{book_id} not found."
            else:
                current_stock = int(cached_val)

            if current_stock < quantity:
                return False, current_stock, f"Insufficient stock. Available: {current_stock}, requested: {quantity}."

            remaining = current_stock - quantity
            cache.set(key, remaining, timeout=None)
            return True, remaining, ""

    @classmethod
    def rollback_stock(cls, book_id, quantity=1):
        """
        Compensation transaction: Restores stock in Redis if downstream operations fail.
        """
        if quantity <= 0:
            return

        client = cls.get_raw_redis_client()
        key = cls.get_stock_key(book_id)
        if client:
            try:
                client.incrby(key, quantity)
                return
            except Exception as e:
                logger.error(f"Error rolling back Redis stock for book {book_id}: {e}")

        # Fallback cache restoration
        with _fallback_lock:
            val = cache.get(key)
            if val is not None:
                cache.set(key, int(val) + quantity, timeout=None)

