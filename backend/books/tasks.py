"""
Asynchronous tasks for FolioVerse books app.
Handles inventory reconciliation and background synchronization.
"""
import logging

logger = logging.getLogger(__name__)

try:
    from celery import shared_task
except ImportError:
    def shared_task(func):
        return func


@shared_task
def sync_inventory_from_redis_to_db(book_id):
    """
    Asynchronously syncs inventory from Redis cache back to PostgreSQL.
    """
    from .models import Book
    from .redis_inventory import RedisInventoryManager

    cached_stock = RedisInventoryManager.get_stock(book_id)
    if cached_stock is not None:
        updated = Book.objects.filter(id=book_id).update(stock=cached_stock)
        logger.info(f"Asynchronously synced Book #{book_id} stock to {cached_stock} (rows: {updated})")
        return f"Synced Book #{book_id} stock to {cached_stock}"
    return f"Book #{book_id} had no cached stock in Redis"


@shared_task
def expire_stale_unpaid_mfs_orders(max_age_minutes=20):
    """
    Periodic cleanup task: cancels abandoned unpaid MFS orders older than `max_age_minutes`
    (that have not submitted a Transaction ID / PENDING_VERIFICATION proof) and restores
    PostgreSQL and Redis stock so inventory cannot be locked indefinitely.
    """
    from datetime import timedelta
    from django.db import transaction
    from django.utils import timezone
    from .models import Order, PaymentTransaction
    from .payment_gateway import gateway_provider

    cutoff = timezone.now() - timedelta(minutes=max_age_minutes)
    stale_orders = Order.objects.filter(
        status='confirmed',
        payment_status='pending',
        payment_method__in=['bkash', 'nagad', 'rocket'],
        transaction_id='',
        created_at__lt=cutoff,
    ).exclude(transactions__status='PENDING_VERIFICATION')

    cancelled_count = 0
    for order in stale_orders:
        with transaction.atomic():
            if gateway_provider._restore_order_inventory_and_cancel(order):
                PaymentTransaction.objects.filter(
                    order=order,
                    status__in=['INITIATED', 'OTP_SENT', 'OTP_VERIFIED'],
                ).update(status='EXPIRED')
                cancelled_count += 1

    if cancelled_count:
        logger.info(f"Expired {cancelled_count} stale unpaid MFS orders and restored stock.")
    return cancelled_count
