import re
import time
import uuid
import random
from decimal import Decimal
from django.core import signing
from django.core.cache import cache
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.contrib.auth.models import User
from rest_framework import viewsets, permissions, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from django_filters.rest_framework import DjangoFilterBackend

from .models import Book, Order, OrderItem, ContactInquiry, PaymentTransaction, TAXONOMY_CACHE_KEY
from .serializers import BookSerializer, OrderSerializer, OrderItemSerializer, ContactInquirySerializer, sanitize_text
from .pagination import BookPagination
from .filters import BookFilter
from .payment_gateway import gateway_provider
from .permissions import IsOwnerOrReadOnly, IsOrderParticipantOrAdmin, IsContactManagerOrSubmitOnly
from .redis_inventory import RedisInventoryManager
from accounts.throttles import CheckoutAnonRateThrottle

PAYMENT_TOKEN_SALT = 'folioverse.payment.initiate'
PAYMENT_TOKEN_MAX_AGE = 1800  # 30 minutes
MAX_ORDER_ITEM_QUANTITY = 20
MAX_CART_TOTAL_ITEMS = 50


def _generate_payment_token(order):
    """Issues an HMAC-signed short-lived token authorizing gateway initiation for this order."""
    return signing.dumps(
        {'order_id': order.id, 'order_number': order.order_number},
        salt=PAYMENT_TOKEN_SALT,
    )


def _verify_payment_token(token, order_id):
    """Validates that signed payment_token matches the requested order_id and has not expired."""
    if not token:
        return False
    try:
        payload = signing.loads(token, salt=PAYMENT_TOKEN_SALT, max_age=PAYMENT_TOKEN_MAX_AGE)
        return str(payload.get('order_id')) == str(order_id)
    except signing.BadSignature:
        return False


def _authorize_gateway_session(request, session_id, payment_token=''):
    """
    Ensures the caller of a gateway session endpoint holds either a valid signed
    payment_token matching the transaction's order, or authenticated order ownership / admin privileges.
    """
    try:
        parsed_uuid = uuid.UUID(str(session_id))
    except (ValueError, TypeError, AttributeError):
        return False, Response({"error": "Invalid session_id format."}, status=status.HTTP_400_BAD_REQUEST)

    txn = PaymentTransaction.objects.select_related('order').filter(session_id=parsed_uuid).first()
    if not txn:
        is_auth = bool(request.user and request.user.is_authenticated)
        has_valid_sig = False
        if payment_token:
            try:
                signing.loads(payment_token, salt=PAYMENT_TOKEN_SALT, max_age=PAYMENT_TOKEN_MAX_AGE)
                has_valid_sig = True
            except signing.BadSignature:
                has_valid_sig = False
        if not is_auth and not has_valid_sig:
            return False, Response(
                {"error": "A valid signed payment_token or authenticated order ownership is required."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return True, None

    has_valid_token = _verify_payment_token(payment_token, txn.order_id)
    is_owner_or_admin = bool(
        request.user
        and request.user.is_authenticated
        and (
            request.user.is_staff
            or request.user.is_superuser
            or txn.order.user_id == request.user.id
        )
    )
    if not has_valid_token and not is_owner_or_admin:
        return False, Response(
            {"error": "You are not authorized to access this payment session."},
            status=status.HTTP_403_FORBIDDEN,
        )
    return True, None


class BookViewSet(viewsets.ModelViewSet):
    """
    ModelViewSet providing full CRUD & Marketplace operations for FolioVerse Book Store:
    - GET /api/books/                (List all books, paginated 10/page)
    - POST /api/books/               (List/Sell a new book - Authenticated or seller)
    - GET /api/books/<id>/           (Retrieve single book by ID)
    - PUT /api/books/<id>/           (Update book details - Owner/Seller or Admin only)
    - PATCH /api/books/<id>/         (Partial update - Owner/Seller or Admin only)
    - DELETE /api/books/<id>/        (Delete a book - Owner/Seller or Admin only)
    - POST /api/books/<id>/buy/      (Transaction-safe atomic purchase with inventory decrement)
    - GET /api/books/taxonomy/       (Hierarchical categories & subcategories overview)
    """
    queryset = Book.objects.all().select_related('seller')
    serializer_class = BookSerializer
    permission_classes = [IsOwnerOrReadOnly]
    pagination_class = BookPagination

    # Filter backends
    filter_backends = [
        DjangoFilterBackend,
        filters.SearchFilter,
        filters.OrderingFilter,
    ]
    filterset_class = BookFilter
    search_fields = ['title', 'author', 'subcategory', 'language', 'isbn']
    ordering_fields = ['price', 'title', 'published_date', 'stock', 'created_at']
    ordering = ['-id']

    # Throttling
    throttle_classes = [AnonRateThrottle, UserRateThrottle]

    def perform_create(self, serializer):
        # Attach current logged in user as seller if authenticated
        if self.request.user and self.request.user.is_authenticated:
            serializer.save(seller=self.request.user)
        else:
            serializer.save()

    @action(
        detail=True,
        methods=['post'],
        permission_classes=[permissions.AllowAny],
        throttle_classes=[CheckoutAnonRateThrottle, UserRateThrottle],
    )
    def buy(self, request, pk=None):
        """
        High-scale, concurrency-safe flash-sale purchase endpoint.
        Manages atomic inventory decrements in Redis via Lua scripts and enforces
        row-level select_for_update() consistency inside PostgreSQL on commit.
        """
        try:
            quantity = int(request.data.get('quantity', 1))
        except (TypeError, ValueError):
            return Response(
                {"error": "Purchase quantity must be a valid integer."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if quantity <= 0 or quantity > MAX_ORDER_ITEM_QUANTITY:
            return Response(
                {"error": f"Purchase quantity must be between 1 and {MAX_ORDER_ITEM_QUANTITY}."},
                status=status.HTTP_400_BAD_REQUEST
            )

        payment_method = (request.data.get('payment_method') or 'cod').lower()
        if payment_method not in ['bkash', 'nagad', 'rocket', 'cod']:
            return Response(
                {"error": f"Invalid payment method '{payment_method}'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            book = Book.objects.using('default').get(pk=pk)
        except Book.DoesNotExist:
            return Response({"error": "Book not found."}, status=status.HTTP_404_NOT_FOUND)

        # 1. High-throughput atomic Redis Lua decrement
        success, remaining_stock, error_msg = RedisInventoryManager.decrement_stock(
            book.id, quantity, db_fallback_book=book
        )
        if not success:
            return Response(
                {
                    "error": error_msg or f"Insufficient stock. Only {book.stock} item(s) available for '{book.title}'.",
                    "available_stock": remaining_stock
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # 2. Persist inventory state with DB row-lock guard (prevents out-of-order overwrites or fallback races)
        try:
            with transaction.atomic():
                locked_book = Book.objects.select_for_update().get(pk=book.id)
                if locked_book.stock < quantity:
                    raise ValueError(
                        f"Insufficient stock. Only {locked_book.stock} item(s) available for '{locked_book.title}'."
                    )

                locked_book.stock -= quantity
                if not locked_book.seller:
                    default_seller = User.objects.filter(profile__role='seller').first() or User.objects.filter(is_staff=True).first()
                    if default_seller:
                        locked_book.seller = default_seller
                locked_book._skip_redis_warm = True
                locked_book.save()

                buyer_user = request.user if (request.user and request.user.is_authenticated) else None
                raw_name = (request.data.get('customer_name') or '').strip()
                if not raw_name:
                    raw_name = (buyer_user.get_full_name() or buyer_user.username) if buyer_user else 'Direct Buyer'
                customer_name = sanitize_text(raw_name) or 'Direct Buyer'

                customer_email = (request.data.get('customer_email') or '').strip()
                if not customer_email:
                    customer_email = buyer_user.email if (buyer_user and buyer_user.email) else 'buyer@folioverse.com'
                try:
                    validate_email(customer_email)
                except DjangoValidationError:
                    raise ValueError("Please provide a valid email address.")

                customer_phone = sanitize_text((request.data.get('customer_phone') or '').strip() or '01700000000')
                shipping_address = sanitize_text((request.data.get('shipping_address') or '').strip() or 'Standard Courier Delivery')
                # Ignore client-supplied transaction_id at creation; proofs must go through gateway-submit-payment
                transaction_id = ''
                initial_pay_status = 'pending'

                item_subtotal = Decimal(str(locked_book.price)) * quantity
                order_number = f"FV-ORD-{int(time.time())}-{random.randint(1000, 9999)}"

                order = Order.objects.create(
                    order_number=order_number,
                    user=buyer_user,
                    customer_name=customer_name,
                    customer_email=customer_email,
                    customer_phone=customer_phone,
                    shipping_address=shipping_address,
                    payment_method=payment_method,
                    payment_status=initial_pay_status,
                    transaction_id=transaction_id,
                    total_amount=item_subtotal,
                    status='confirmed',
                )

                OrderItem.objects.create(
                    order=order,
                    book=locked_book,
                    title=locked_book.title,
                    author=locked_book.author,
                    category=locked_book.category or 'Literature & Novel',
                    cover_image=locked_book.cover_image or '',
                    unit_price=locked_book.price,
                    quantity=quantity,
                    subtotal=item_subtotal,
                )
        except ValueError as e:
            RedisInventoryManager.rollback_stock(book.id, quantity)
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            # Compensate in Redis if database persistence fails
            RedisInventoryManager.rollback_stock(book.id, quantity)
            return Response(
                {"error": f"Failed to persist purchase transaction: {str(e)}"},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )

        total_amount = float(locked_book.price) * quantity

        return Response({
            "message": f"Successfully purchased {quantity} copy(ies) of '{locked_book.title}'!",
            "order": {
                "order_id": order.id,
                "order_number": order.order_number,
                "book_id": locked_book.id,
                "title": locked_book.title,
                "author": locked_book.author,
                "category": locked_book.category,
                "subcategory": locked_book.subcategory,
                "quantity": quantity,
                "unit_price": str(locked_book.price),
                "total_amount": f"{total_amount:.2f}",
                "remaining_stock": locked_book.stock,
                "status": locked_book.status,
                "payment_method": order.payment_method,
                "payment_status": order.payment_status,
                "transaction_id": order.transaction_id,
                "payment_token": _generate_payment_token(order),
            }
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], permission_classes=[permissions.AllowAny])
    def taxonomy(self, request):
        """
        Returns structured category and subcategory hierarchy with active live counts (cached in Redis/cache).
        """
        cached_payload = cache.get(TAXONOMY_CACHE_KEY)
        if cached_payload is not None:
            return Response(cached_payload)

        taxonomy_data = {
            "Science": [
                "Physics",
                "Astronomy & Cosmology",
                "Biology & Genetics",
                "Computer Science",
                "Environmental Science"
            ],
            "Technology": [
                "Artificial Intelligence & ML",
                "Web & Cloud Engineering",
                "Cybersecurity & Networks",
                "Software Architecture",
                "Mobile Development"
            ],
            "Fiction": [
                "Science Fiction",
                "Mystery & Detective",
                "Fantasy & Magic",
                "Psychological Thriller",
                "Historical Fiction"
            ],
            "Literature & Novel": [
                "Bengali Literature",
                "English Literature",
                "World Classics",
                "Poetry & Plays",
                "Contemporary Novels"
            ],
            "Music": [
                "Music Theory & Composition",
                "History & World Music",
                "Biographies & Memoirs",
                "Instruments & Performance"
            ]
        }

        # High-efficiency SQL aggregation: retrieve category distribution in a single GROUP BY query
        category_counts = {
            item['category'].lower(): item['total']
            for item in Book.objects.values('category').annotate(total=Count('id'))
            if item.get('category')
        }

        # Single aggregate query for total catalog and active inventory metrics
        catalog_metrics = Book.objects.aggregate(
            total_catalog_size=Count('id'),
            in_stock_count=Count('id', filter=Q(stock__gt=0))
        )

        stats = {}
        for cat, subcats in taxonomy_data.items():
            stats[cat] = {
                "subcategories": subcats,
                "total_books": category_counts.get(cat.lower(), 0),
            }

        payload = {
            "categories": stats,
            "total_catalog_size": catalog_metrics['total_catalog_size'] or 0,
            "in_stock_count": catalog_metrics['in_stock_count'] or 0,
        }
        cache.set(TAXONOMY_CACHE_KEY, payload, timeout=300)
        return Response(payload)


class OrderViewSet(viewsets.ModelViewSet):
    """
    ViewSet for handling Cart and Book orders:
    - POST /api/orders/                 (Create new order with bKash, Nagad, Rocket, or COD)
    - GET /api/orders/                  (List orders - auto-scoped to current buyer or full store for admin)
    - GET /api/orders/<id>/             (Retrieve single order with order items)
    - POST /api/orders/process-payment/ (Automated API Payment Gateway for bKash, Nagad & Rocket)
    """
    serializer_class = OrderSerializer
    permission_classes = [IsOrderParticipantOrAdmin]
    ordering = ['-id']

    def get_throttles(self):
        if self.action == 'create':
            return [CheckoutAnonRateThrottle(), UserRateThrottle()]
        return [AnonRateThrottle(), UserRateThrottle()]

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            # Zero-Trust: Anonymous callers cannot query order listings or details
            return Order.objects.none()

        qs = Order.objects.all().prefetch_related('items')

        # Admin and staff can inspect all store orders or filter by query parameters
        if user.is_staff or user.is_superuser:
            email = self.request.query_params.get('customer_email') or self.request.query_params.get('email')
            username = self.request.query_params.get('customer_username') or self.request.query_params.get('username')
            if email:
                qs = qs.filter(customer_email__iexact=email.strip())
            elif username:
                qs = qs.filter(Q(user__username__iexact=username.strip()) | Q(customer_name__iexact=username.strip()))
            return qs.order_by('-id')

        # Regular authenticated users: indexed subqueries instead of LEFT OUTER JOIN + DISTINCT
        buyer_order_ids = Order.objects.filter(user=user).values_list('id', flat=True)
        seller_order_ids = OrderItem.objects.filter(book__seller=user).values_list('order_id', flat=True)
        return qs.filter(Q(id__in=buyer_order_ids) | Q(id__in=seller_order_ids)).order_by('-id')

    @action(detail=False, methods=['get'], url_path='buyer-summary', permission_classes=[permissions.IsAuthenticated])
    def buyer_summary(self, request):
        """
        High-scale, database-aggregated analytics endpoint for the Buyer Dashboard.
        Uses 100% database-level SQL pushdown aggregations instead of loading full querysets into Python memory.
        """
        is_admin_user = bool(request.user.is_staff or request.user.is_superuser)
        username_param = request.query_params.get('username') or request.query_params.get('customer_username')
        email_param = request.query_params.get('email') or request.query_params.get('customer_email')

        if is_admin_user and (username_param or email_param):
            if username_param:
                target_user = User.objects.filter(username__iexact=username_param.strip()).first()
            else:
                target_user = User.objects.filter(email__iexact=email_param.strip()).first()
        else:
            target_user = request.user
            username_param = None
            email_param = None

        orders_qs = Order.objects.filter(user=target_user) if target_user else Order.objects.none()

        cleared_order_filter = Q(payment_status='paid') | Q(status='delivered')

        # 1. Headline buyer metrics aggregated at SQL level
        order_metrics = orders_qs.exclude(status='cancelled').aggregate(
            total_orders=Count('id'),
            total_spent=Sum('total_amount'),
            cleared_payment_amount=Sum('total_amount', filter=cleared_order_filter),
        )

        total_orders = order_metrics['total_orders'] or 0
        total_spent = order_metrics['total_spent'] or Decimal('0.00')
        cleared_payment_amount = order_metrics['cleared_payment_amount'] or Decimal('0.00')

        # 2. Aggregations over OrderItems belonging to this buyer's orders
        buyer_items = OrderItem.objects.filter(order__in=orders_qs).exclude(order__status='cancelled') if target_user else OrderItem.objects.none()

        item_metrics = buyer_items.aggregate(
            total_books_ordered=Sum('quantity'),
            total_books_cleared=Sum('quantity', filter=Q(order__payment_status='paid') | Q(order__status='delivered'))
        )
        total_books_ordered = item_metrics['total_books_ordered'] or 0
        total_books_cleared = item_metrics['total_books_cleared'] or 0

        # 3. Database Group-By for categories ordered
        cat_order_rows = buyer_items.values('category').annotate(
            count=Sum('quantity'),
            total_amount=Sum('subtotal')
        ).order_by('-count')

        categories_ordered = [
            {
                'category': row['category'] or 'Literature & Novel',
                'count': row['count'],
                'total_amount': f"{(row['total_amount'] or Decimal('0.00')):.2f}",
                'percentage': round((row['count'] / total_books_ordered * 100), 1) if total_books_ordered > 0 else 0
            }
            for row in cat_order_rows
        ]

        # 4. Database Group-By for cleared categories
        cat_cleared_rows = buyer_items.filter(
            Q(order__payment_status='paid') | Q(order__status='delivered')
        ).values('category').annotate(
            count=Sum('quantity'),
            total_amount=Sum('subtotal')
        ).order_by('-count')

        cleared_categories = [
            {
                'category': row['category'] or 'Literature & Novel',
                'count': row['count'],
                'total_amount': f"{(row['total_amount'] or Decimal('0.00')):.2f}",
                'percentage': round((row['count'] / total_books_cleared * 100), 1) if total_books_cleared > 0 else 0
            }
            for row in cat_cleared_rows
        ]

        # 5. Database Group-By for payment methods
        payment_breakdown_map = {
            'bkash': {'label': 'bKash Mobile Banking', 'orders': 0, 'books': 0, 'amount': Decimal('0.00'), 'cleared': False},
            'nagad': {'label': 'Nagad Mobile Banking', 'orders': 0, 'books': 0, 'amount': Decimal('0.00'), 'cleared': False},
            'rocket': {'label': 'Rocket Mobile Banking', 'orders': 0, 'books': 0, 'amount': Decimal('0.00'), 'cleared': False},
            'cod': {'label': 'Cash on Delivery (COD)', 'orders': 0, 'books': 0, 'amount': Decimal('0.00'), 'cleared': False},
        }

        pay_rows = orders_qs.exclude(status='cancelled').values('payment_method').annotate(
            orders_count=Count('id'),
            paid_count=Count('id', filter=cleared_order_filter),
            total_amount=Sum('total_amount'),
            books_count=Sum('items__quantity')
        )

        for r in pay_rows:
            m = (r['payment_method'] or 'cod').lower()
            if m not in payment_breakdown_map:
                payment_breakdown_map[m] = {'label': m.upper(), 'orders': 0, 'books': 0, 'amount': Decimal('0.00'), 'cleared': False}
            payment_breakdown_map[m]['orders'] = r['orders_count']
            payment_breakdown_map[m]['books'] = r['books_count'] or 0
            payment_breakdown_map[m]['amount'] = r['total_amount'] or Decimal('0.00')
            payment_breakdown_map[m]['cleared'] = bool(r['paid_count'])

        formatted_payment_breakdown = [
            {
                'method': k,
                'label': v['label'],
                'orders': v['orders'],
                'books': v['books'],
                'amount': f"{v['amount']:.2f}",
                'is_cleared': v['cleared'],
            }
            for k, v in payment_breakdown_map.items() if v['orders'] > 0
        ]

        serialized_orders = OrderSerializer(orders_qs.prefetch_related('items')[:30], many=True).data

        return Response({
            'buyer_username': target_user.username if target_user else username_param or 'Guest Buyer',
            'buyer_email': target_user.email if target_user else email_param or '',
            'total_orders': total_orders,
            'total_books_ordered': total_books_ordered,
            'total_spent': f"{total_spent:.2f}",
            'cleared_payment_amount': f"{cleared_payment_amount:.2f}",
            'cleared_books_count': total_books_cleared,
            'categories_ordered': categories_ordered,
            'cleared_categories': cleared_categories,
            'payment_methods_breakdown': formatted_payment_breakdown,
            'recent_orders': serialized_orders,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='seller-summary', permission_classes=[permissions.IsAuthenticated])
    def seller_summary(self, request):
        """
        Database-aggregated analytics endpoint for marketplace book sellers:
        - Authenticated seller accesses their aggregated dashboard.
        - Staff can view other sellers via ?seller_username= or ?username=.
        """
        is_admin_user = bool(request.user.is_staff or request.user.is_superuser)
        username_param = request.query_params.get('seller_username') or request.query_params.get('username')

        if is_admin_user and username_param:
            target_user = User.objects.filter(username__iexact=username_param.strip()).first() or request.user
        else:
            target_user = request.user

        is_privileged_admin = bool(
            target_user and (
                target_user.is_staff or
                target_user.is_superuser
            )
        )

        if is_privileged_admin:
            seller_books = Book.objects.filter(Q(seller=target_user) | Q(seller__isnull=True))
            seller_items_qs = OrderItem.objects.filter(Q(book__seller=target_user) | Q(book__seller__isnull=True))
            pending_fulfillments = Order.objects.filter(
                Q(items__book__seller=target_user) | Q(items__book__seller__isnull=True),
                status__in=['confirmed', 'processing']
            ).distinct().count()
        else:
            seller_books = Book.objects.filter(seller=target_user) if target_user else Book.objects.none()
            seller_items_qs = OrderItem.objects.filter(book__seller=target_user) if target_user else OrderItem.objects.none()
            pending_fulfillments = Order.objects.filter(
                items__book__seller=target_user,
                status__in=['confirmed', 'processing']
            ).distinct().count() if target_user else 0

        # Database aggregation over seller catalog metrics
        book_metrics = seller_books.aggregate(
            total_listed=Count('id'),
            active_stock=Sum('stock'),
            low_stock_count=Count('id', filter=Q(stock__lte=3, stock__gt=0)),
            out_of_stock_count=Count('id', filter=Q(stock=0))
        )

        total_listed = book_metrics['total_listed'] or 0
        active_stock = book_metrics['active_stock'] or 0
        low_stock_count = book_metrics['low_stock_count'] or 0
        out_of_stock_count = book_metrics['out_of_stock_count'] or 0

        # Database aggregation over seller sales metrics (excluding cancelled orders)
        sales_metrics = seller_items_qs.exclude(order__status='cancelled').aggregate(
            total_sold_units=Sum('quantity'),
            total_revenue=Sum('subtotal'),
        )
        total_sold_units = sales_metrics['total_sold_units'] or 0
        total_revenue = sales_metrics['total_revenue'] or Decimal('0.00')

        # Incoming orders containing this seller's books (indexed slice)
        seller_items = seller_items_qs.select_related('order', 'book').order_by('-id')[:100]

        # Group items by order
        orders_map = {}
        for itm in seller_items:
            ord_obj = itm.order
            if ord_obj.id not in orders_map:
                orders_map[ord_obj.id] = {
                    'order_id': ord_obj.id,
                    'order_number': ord_obj.order_number,
                    'customer_name': ord_obj.customer_name,
                    'customer_email': ord_obj.customer_email,
                    'customer_phone': ord_obj.customer_phone,
                    'shipping_address': ord_obj.shipping_address,
                    'payment_method': ord_obj.payment_method,
                    'payment_status': ord_obj.payment_status,
                    'transaction_id': ord_obj.transaction_id,
                    'status': ord_obj.status,
                    'total_order_amount': str(ord_obj.total_amount),
                    'created_at': ord_obj.created_at.isoformat(),
                    'seller_items': [],
                    'seller_subtotal': Decimal('0.00'),
                }
            orders_map[ord_obj.id]['seller_items'].append({
                'item_id': itm.id,
                'book_id': itm.book.id if itm.book else None,
                'title': itm.title,
                'author': itm.author,
                'category': itm.category,
                'cover_image': itm.cover_image or (itm.book.cover_image if itm.book else ''),
                'unit_price': str(itm.unit_price),
                'quantity': itm.quantity,
                'subtotal': str(itm.subtotal),
            })
            orders_map[ord_obj.id]['seller_subtotal'] += itm.subtotal

        # Format orders list
        incoming_orders = []
        for ord_data in orders_map.values():
            ord_data['seller_subtotal'] = str(ord_data['seller_subtotal'])
            incoming_orders.append(ord_data)

        # Serialized seller books (limited to 50 for quick modal view)
        serialized_books = BookSerializer(seller_books.order_by('-id')[:50], many=True).data

        return Response({
            'seller_username': target_user.username if target_user else 'Unknown Seller',
            'seller_email': target_user.email if target_user else '',
            'total_listed_books': total_listed,
            'active_stock': active_stock,
            'low_stock_count': low_stock_count,
            'out_of_stock_count': out_of_stock_count,
            'total_sold_units': total_sold_units,
            'total_revenue': f"{total_revenue:.2f}",
            'pending_fulfillments': pending_fulfillments,
            'incoming_orders': incoming_orders,
            'catalog_books': serialized_books,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='admin-summary', permission_classes=[permissions.IsAdminUser])
    def admin_summary(self, request):
        """
        High-scale, database-aggregated executive analytics endpoint for Store Administrators:
        - Overall sales volume, cleared revenue vs pending.
        - Total orders, pending fulfillments, delivered orders.
        - Payment gateway breakdown (bKash, Nagad, Rocket, COD).
        - Total catalog size, stock count, low stock (< 3), out of stock (0).
        - Platform user accounts (buyers vs sellers).
        - Real-time customer orders with complete payment and item details.
        """
        all_orders = Order.objects.all().prefetch_related('items__book')
        active_orders = all_orders.exclude(status='cancelled')

        cleared_filter = Q(payment_status='paid') | Q(status='delivered')

        order_metrics = active_orders.aggregate(
            total_orders=Count('id'),
            total_revenue=Sum('total_amount'),
            cleared_revenue=Sum('total_amount', filter=cleared_filter),
            pending_orders=Count('id', filter=Q(status__in=['confirmed', 'processing'])),
            completed_orders=Count('id', filter=Q(status='delivered')),
        )

        # Manual Send Money orders with submitted TrxID awaiting Admin verification & approval
        pending_verifications_qs = active_orders.filter(
            payment_method__in=['bkash', 'nagad', 'rocket', 'BKASH', 'NAGAD', 'ROCKET'],
            payment_status='pending',
        ).exclude(transaction_id='').order_by('-id')

        catalog_metrics = Book.objects.aggregate(
            total_books=Count('id'),
            total_stock=Sum('stock'),
            low_stock=Count('id', filter=Q(stock__lte=3, stock__gt=0)),
            out_of_stock=Count('id', filter=Q(stock=0)),
        )

        # Payment methods breakdown (non-cancelled)
        pay_rows = active_orders.values('payment_method').annotate(
            orders_count=Count('id'),
            total_amount=Sum('total_amount')
        ).order_by('-orders_count')

        payment_breakdown = [
            {
                'method': row['payment_method'],
                'orders_count': row['orders_count'],
                'amount': f"{(row['total_amount'] or Decimal('0.00')):.2f}",
            }
            for row in pay_rows
        ]

        from accounts.models import UserProfile
        total_buyers = UserProfile.objects.filter(role=UserProfile.Role.BUYER).count()
        total_sellers = UserProfile.objects.filter(role=UserProfile.Role.SELLER).count()

        recent_orders = OrderSerializer(all_orders.order_by('-id')[:50], many=True).data
        pending_verifications = OrderSerializer(pending_verifications_qs[:30], many=True).data

        return Response({
            'total_orders': order_metrics['total_orders'] or 0,
            'total_revenue': f"{(order_metrics['total_revenue'] or Decimal('0.00')):.2f}",
            'cleared_revenue': f"{(order_metrics['cleared_revenue'] or Decimal('0.00')):.2f}",
            'pending_orders': order_metrics['pending_orders'] or 0,
            'completed_orders': order_metrics['completed_orders'] or 0,
            'pending_verifications_count': pending_verifications_qs.count(),
            'pending_verifications': pending_verifications,
            'merchant_number': gateway_provider.MERCHANT_NUMBER,
            'total_books': catalog_metrics['total_books'] or 0,
            'total_stock': catalog_metrics['total_stock'] or 0,
            'low_stock_count': catalog_metrics['low_stock'] or 0,
            'out_of_stock_count': catalog_metrics['out_of_stock'] or 0,
            'total_buyers': total_buyers,
            'total_sellers': total_sellers,
            'payment_breakdown': payment_breakdown,
            'recent_orders': recent_orders,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='pending-count', permission_classes=[permissions.IsAdminUser])
    def pending_count(self, request):
        """
        Lightweight indexed COUNT(*) endpoint for the Admin Navbar badge.
        Replaces heavy 25s admin-summary polling.
        """
        count = (
            Order.objects.filter(
                payment_method__in=['bkash', 'nagad', 'rocket', 'BKASH', 'NAGAD', 'ROCKET'],
                payment_status='pending',
            )
            .exclude(status='cancelled')
            .exclude(transaction_id='')
            .count()
        )
        return Response({'count': count}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post', 'patch'], url_path='update-status', permission_classes=[permissions.IsAuthenticated])
    def update_status(self, request, pk=None):
        """
        Allows seller or admin to approve / update order status (e.g. processing, shipped, delivered, cancelled)
        and moderate payment status. Strictly checks ownership to prevent IDOR status manipulation.
        """
        order = self.get_object()

        # Authorization: caller must be administrator or seller of at least one book in this order
        is_admin = bool(request.user.is_staff or request.user.is_superuser)
        is_order_seller = order.items.filter(book__seller=request.user).exists()
        if not (is_admin or is_order_seller):
            return Response(
                {"error": "You do not have permission to update the status of this order."},
                status=status.HTTP_403_FORBIDDEN
            )

        new_status = request.data.get('status')
        new_payment_status = request.data.get('payment_status')
        new_transaction_id = request.data.get('transaction_id')

        # Only Store Administrators can approve MFS (bKash/Nagad/Rocket) payments as 'paid'
        if (
            not is_admin
            and new_payment_status == 'paid'
            and order.payment_method.lower() in ['bkash', 'nagad', 'rocket']
        ):
            return Response(
                {"error": "Only Store Administrators can verify and approve bKash/Nagad/Rocket payments."},
                status=status.HTTP_403_FORBIDDEN
            )

        valid_statuses = [c[0] for c in Order.ORDER_STATUS_CHOICES]
        if new_status:
            if new_status not in valid_statuses:
                return Response(
                    {"error": f"Invalid order status '{new_status}'. Allowed: {', '.join(valid_statuses)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )

        valid_pay_statuses = [c[0] for c in Order.PAYMENT_STATUS_CHOICES]
        if new_payment_status:
            if new_payment_status not in valid_pay_statuses:
                return Response(
                    {"error": f"Invalid payment status '{new_payment_status}'. Allowed: {', '.join(valid_pay_statuses)}"},
                    status=status.HTTP_400_BAD_REQUEST
                )

        with transaction.atomic():
            locked_order = Order.objects.select_for_update().get(pk=order.pk)

            # Prevent reviving cancelled orders (stock already restored) or downgrading settled orders
            if locked_order.status == 'cancelled':
                return Response(
                    {"error": "Cancelled orders cannot be reactivated after stock restoration."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if locked_order.payment_status == 'paid' and new_payment_status in ('pending', 'failed'):
                return Response(
                    {"error": "Paid orders cannot be reverted to pending or failed."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if locked_order.payment_status == 'paid' and new_status == 'cancelled':
                return Response(
                    {"error": "Paid orders cannot be cancelled via status update."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if new_status == 'cancelled':
                gateway_provider._restore_order_inventory_and_cancel(locked_order)
                locked_order.refresh_from_db()
                PaymentTransaction.objects.filter(order=locked_order).exclude(status='PAID').update(status='CANCELLED')
            else:
                if new_status:
                    locked_order.status = new_status
                if new_payment_status:
                    locked_order.payment_status = new_payment_status
                    if new_payment_status == 'paid':
                        PaymentTransaction.objects.filter(order=locked_order).exclude(status='CANCELLED').update(
                            status='PAID',
                            transaction_id=locked_order.transaction_id or '',
                        )
                if new_transaction_id and is_admin:
                    locked_order.transaction_id = sanitize_text(str(new_transaction_id).strip())
                locked_order.save()
            order = locked_order

        return Response({
            "message": f"Order #{order.order_number} status updated to '{order.status}'.",
            "order": OrderSerializer(order).data
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='process-payment', permission_classes=[permissions.IsAuthenticated])
    def process_payment(self, request):
        """
        Authenticated manual payment proof submission endpoint for bKash, Nagad, and Rocket.
        Stores sender mobile number & Transaction ID with payment_status='pending' for Admin approval.
        Never marks orders 'paid' from client-supplied requests.
        """
        provider = (request.data.get('provider') or 'bkash').lower()
        account_number = (request.data.get('account_number') or '').strip()
        transaction_id = (request.data.get('transaction_id') or '').strip().upper()
        order_id = request.data.get('order_id')
        order_number = request.data.get('order_number')

        if provider not in ['bkash', 'nagad', 'rocket']:
            return Response(
                {"error": f"Invalid mobile banking provider '{provider}'. Must be 'bkash', 'nagad', or 'rocket'."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not account_number:
            return Response(
                {"error": f"Please enter your {provider.upper()} sender mobile number (e.g. 017XXXXXXXX)."},
                status=status.HTTP_400_BAD_REQUEST
            )

        clean_num = ''.join(ch for ch in account_number if ch.isdigit())
        if len(clean_num) < 11:
            return Response(
                {"error": "Invalid Bangladeshi mobile account number. Must be at least 11 digits (e.g. 017XXXXXXXX)."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if len(transaction_id) < 6 or len(transaction_id) > 64 or not re.match(r'^[A-Z0-9\-_]+$', transaction_id):
            return Response(
                {"error": "Please enter a valid Transaction ID (6-64 alphanumeric characters)."},
                status=status.HTTP_400_BAD_REQUEST
            )

        matching_order = None
        if order_id is not None and str(order_id).strip() != '':
            try:
                parsed_order_id = int(order_id)
            except (TypeError, ValueError):
                return Response({"error": "order_id must be a valid integer."}, status=status.HTTP_400_BAD_REQUEST)
            matching_order = Order.objects.filter(id=parsed_order_id).first()
        elif order_number:
            matching_order = Order.objects.filter(order_number=order_number).first()

        if not matching_order:
            return Response({"error": "Matching order not found."}, status=status.HTTP_404_NOT_FOUND)

        is_admin = bool(request.user.is_staff or request.user.is_superuser)
        is_owner = bool(matching_order.user_id and matching_order.user_id == request.user.id)
        if not (is_admin or is_owner):
            return Response({"error": "You do not have permission to submit payment for this order."}, status=status.HTTP_403_FORBIDDEN)

        if matching_order.payment_status == 'paid':
            return Response({"error": "This order is already paid."}, status=status.HTTP_400_BAD_REQUEST)
        if matching_order.status == 'cancelled':
            return Response({"error": "Cannot submit payment for a cancelled order."}, status=status.HTTP_400_BAD_REQUEST)
        if Order.objects.filter(transaction_id__iexact=transaction_id).exclude(pk=matching_order.pk).exclude(status='cancelled').exists():
            return Response({"error": f"Transaction ID '{transaction_id}' has already been used for another order."}, status=status.HTTP_400_BAD_REQUEST)

        matching_order.payment_status = 'pending'
        matching_order.payment_method = provider
        matching_order.transaction_id = transaction_id
        matching_order.customer_phone = clean_num
        matching_order.save(update_fields=['payment_status', 'payment_method', 'transaction_id', 'customer_phone'])

        return Response({
            "success": True,
            "status": "PENDING_VERIFICATION",
            "payment_status": "pending",
            "provider": provider,
            "provider_name": "bKash" if provider == 'bkash' else "Nagad" if provider == 'nagad' else "Rocket",
            "merchant_number": gateway_provider.MERCHANT_NUMBER,
            "account_number": clean_num,
            "amount": str(matching_order.total_amount),
            "currency": "BDT",
            "transaction_id": transaction_id,
            "order_number": matching_order.order_number,
            "message": f"Send Money proof (TrxID: {transaction_id}) submitted for Admin verification.",
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='gateway-initiate', permission_classes=[permissions.AllowAny])
    def gateway_initiate(self, request):
        """
        Initiates a high-fidelity MFS Payment Gateway session for bKash, Nagad, or Rocket.
        Requires either a valid signed payment_token issued at checkout or authenticated order ownership.
        """
        order_id = request.data.get('order_id')
        payment_token = (request.data.get('payment_token') or '').strip()
        provider = (request.data.get('provider') or 'bkash').lower()
        amount = request.data.get('amount')
        phone = (request.data.get('phone') or '').strip()

        if not order_id:
            return Response({"error": "order_id is required to initiate gateway session."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            order_id = int(order_id)
        except (TypeError, ValueError):
            return Response({"error": "order_id must be a valid integer."}, status=status.HTTP_400_BAD_REQUEST)

        has_valid_token = _verify_payment_token(payment_token, order_id)
        is_authenticated = bool(request.user and request.user.is_authenticated)

        if not has_valid_token and not is_authenticated:
            return Response(
                {"error": "A valid signed payment_token or authenticated order ownership is required."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if not has_valid_token and is_authenticated and not (request.user.is_staff or request.user.is_superuser):
            order_obj = Order.objects.filter(pk=order_id).only('id', 'user_id').first()
            if not order_obj or order_obj.user_id != request.user.id:
                return Response(
                    {"error": "You are not authorized to initiate payment for this order."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        try:
            session_data = gateway_provider.initiate(
                order_id=order_id,
                provider=provider,
                amount=amount,
                customer_phone=phone
            )
            return Response(session_data, status=status.HTTP_200_OK)
        except ValueError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({"error": f"Failed to initiate payment session: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['post'], url_path='gateway-submit-payment', permission_classes=[permissions.AllowAny])
    def gateway_submit_payment(self, request):
        """
        Records buyer's manual Send Money proof (sender number + MFS Transaction ID)
        sent to 01305491964. Marks session as PENDING_VERIFICATION for Admin approval.
        Requires valid signed payment_token or authenticated order ownership.
        """
        session_id = request.data.get('session_id')
        payment_token = (request.data.get('payment_token') or '').strip()
        sender_number = (request.data.get('sender_number') or request.data.get('phone') or '').strip()
        transaction_id = (request.data.get('transaction_id') or '').strip()

        if not session_id:
            return Response({"error": "session_id is required."}, status=status.HTTP_400_BAD_REQUEST)

        authorized, err_response = _authorize_gateway_session(request, session_id, payment_token)
        if not authorized:
            return err_response

        if not sender_number:
            return Response({"error": "Your sender mobile number is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not transaction_id:
            return Response({"error": "Transaction ID (TrxID) is required."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            result = gateway_provider.submit_manual_payment(
                session_id=session_id,
                sender_number=sender_number,
                transaction_id=transaction_id,
            )
            return Response(result, status=status.HTTP_200_OK)
        except ValueError as e:
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            return Response({"error": f"Failed to submit payment proof: {str(e)}"}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['post'], url_path='gateway-cancel', permission_classes=[permissions.AllowAny])
    def gateway_cancel(self, request):
        """
        Cancels active gateway session and restores reserved inventory for unpaid orders.
        Requires valid signed payment_token or authenticated order ownership.
        """
        session_id = request.data.get('session_id')
        payment_token = (request.data.get('payment_token') or '').strip()
        if session_id:
            authorized, err_response = _authorize_gateway_session(request, session_id, payment_token)
            if not authorized:
                return err_response
            res = gateway_provider.cancel(session_id)
            return Response(res, status=status.HTTP_200_OK)
        return Response({"status": "CANCELLED", "restored_stock": False}, status=status.HTTP_200_OK)

    def create(self, request, *args, **kwargs):
        data = request.data
        if not isinstance(data, dict):
            return Response({"error": "Order payload must be a JSON object."}, status=status.HTTP_400_BAD_REQUEST)

        items_data = data.get('items', [])
        if not items_data or not isinstance(items_data, list):
            return Response(
                {"error": "Cart is empty. Please add at least one book to place an order."},
                status=status.HTTP_400_BAD_REQUEST
            )

        customer_name = sanitize_text((data.get('customer_name') or '').strip())
        customer_email = (data.get('customer_email') or '').strip()
        customer_phone = sanitize_text((data.get('customer_phone') or '').strip())
        shipping_address = sanitize_text((data.get('shipping_address') or '').strip())
        payment_method = (data.get('payment_method') or 'cod').lower()
        # Ignore client-supplied transaction_id at creation; proofs must be submitted via gateway-submit-payment
        transaction_id = ''

        if not customer_name:
            return Response({"error": "Full name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if not customer_email:
            return Response({"error": "Email address is required."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_email(customer_email)
        except DjangoValidationError:
            return Response({"error": "Please enter a valid email address."}, status=status.HTTP_400_BAD_REQUEST)
        if not shipping_address:
            return Response({"error": "Shipping address is required."}, status=status.HTTP_400_BAD_REQUEST)

        valid_payment_methods = ['bkash', 'nagad', 'rocket', 'cod']
        if payment_method not in valid_payment_methods:
            return Response(
                {"error": f"Invalid payment method '{payment_method}'. Must be one of: {', '.join(valid_payment_methods)}"},
                status=status.HTTP_400_BAD_REQUEST
            )

        # Every order always begins in 'pending' payment_status (MFS awaits Admin approval; COD settles on delivery)
        initial_payment_status = 'pending'

        # Resolve User association strictly from verified authentication state
        resolved_user = request.user if (request.user and request.user.is_authenticated) else None

        # Validate & aggregate requested quantities per book_id (prevents duplicate-line bugs & quantity DoS)
        qty_by_book = {}
        total_qty = 0
        for item in items_data:
            if not isinstance(item, dict):
                return Response({"error": "Invalid order item payload."}, status=status.HTTP_400_BAD_REQUEST)
            raw_book_id = item.get('book_id') or item.get('id')
            try:
                book_id = int(raw_book_id)
                qty = int(item.get('quantity', 1))
            except (TypeError, ValueError):
                return Response(
                    {"error": "Each order item must have valid integer book_id and quantity."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if qty <= 0 or qty > MAX_ORDER_ITEM_QUANTITY:
                return Response(
                    {"error": f"Quantity for book ID {book_id} must be between 1 and {MAX_ORDER_ITEM_QUANTITY}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            qty_by_book[book_id] = qty_by_book.get(book_id, 0) + qty
            if qty_by_book[book_id] > MAX_ORDER_ITEM_QUANTITY:
                return Response(
                    {"error": f"Maximum {MAX_ORDER_ITEM_QUANTITY} copies allowed per book in a single order."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            total_qty += qty

        if total_qty > MAX_CART_TOTAL_ITEMS:
            return Response(
                {"error": f"Maximum {MAX_CART_TOTAL_ITEMS} total books allowed per order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        sorted_book_ids = sorted(qty_by_book.keys())
        books_map = Book.objects.using('default').in_bulk(sorted_book_ids)
        for book_id in sorted_book_ids:
            if book_id not in books_map:
                return Response(
                    {"error": f"Book with ID {book_id} was not found in catalog."},
                    status=status.HTTP_404_NOT_FOUND
                )

        # Atomic Redis inventory reservation for all cart items (Flash-Sale Safe, sorted order prevents deadlocks)
        decremented_items = []
        for book_id in sorted_book_ids:
            book = books_map[book_id]
            qty = qty_by_book[book_id]
            success, remaining, err = RedisInventoryManager.decrement_stock(
                book.id, qty, db_fallback_book=book
            )
            if not success:
                for b_id, q, _, _ in decremented_items:
                    RedisInventoryManager.rollback_stock(b_id, q)
                return Response(
                    {
                        "error": f"Insufficient stock for '{book.title}'. Available: {book.stock}, requested: {qty}.",
                        "book_id": book.id,
                        "available_stock": remaining,
                    },
                    status=status.HTTP_400_BAD_REQUEST
                )
            decremented_items.append((book.id, qty, remaining, book))

        # Database persistence with row-level select_for_update() guard
        try:
            with transaction.atomic():
                locked_books = {
                    b.id: b
                    for b in Book.objects.select_for_update().filter(pk__in=sorted_book_ids).order_by('id')
                }

                order_number = f"FV-ORD-{int(time.time())}-{random.randint(1000, 9999)}"
                order = Order.objects.create(
                    order_number=order_number,
                    user=resolved_user,
                    customer_name=customer_name,
                    customer_email=customer_email,
                    customer_phone=customer_phone,
                    shipping_address=shipping_address,
                    payment_method=payment_method,
                    payment_status=initial_payment_status,
                    transaction_id=transaction_id,
                    total_amount=Decimal('0.00'),
                    status='confirmed',
                )

                default_seller = None
                total_amount = Decimal('0.00')
                created_items = []

                for book_id, qty, _remaining_stock, _book in decremented_items:
                    locked_book = locked_books[book_id]
                    if locked_book.stock < qty:
                        raise ValueError(
                            f"Insufficient stock for '{locked_book.title}'. Available: {locked_book.stock}, requested: {qty}."
                        )

                    locked_book.stock -= qty
                    if not locked_book.seller:
                        if default_seller is None:
                            default_seller = User.objects.filter(profile__role='seller').first() or User.objects.filter(is_staff=True).first()
                        if default_seller:
                            locked_book.seller = default_seller
                    locked_book._skip_redis_warm = True
                    locked_book.save()

                    item_subtotal = locked_book.price * qty
                    total_amount += item_subtotal

                    created_items.append(OrderItem(
                        order=order,
                        book=locked_book,
                        title=locked_book.title,
                        author=locked_book.author,
                        category=locked_book.category or 'Literature & Novel',
                        cover_image=locked_book.cover_image or '',
                        unit_price=locked_book.price,
                        quantity=qty,
                        subtotal=item_subtotal,
                    ))

                OrderItem.objects.bulk_create(created_items)
                order.total_amount = total_amount
                order.save()

                serializer = OrderSerializer(order)
                response_data = dict(serializer.data)
                response_data['payment_token'] = _generate_payment_token(order)
                return Response(response_data, status=status.HTTP_201_CREATED)
        except ValueError as e:
            for b_id, q, _, _ in decremented_items:
                RedisInventoryManager.rollback_stock(b_id, q)
            return Response({"error": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            # If database persistence fails, roll back all reserved inventory in Redis
            for b_id, q, _, _ in decremented_items:
                RedisInventoryManager.rollback_stock(b_id, q)
            raise e


class ContactViewSet(viewsets.ModelViewSet):
    """
    Public submission and Admin moderation endpoint for Contact Inquiries:
    POST /api/contact/ : Dispatches and stores visitor messages with sanitization
    GET /api/contact/  : Restricted to store administrator (prevents PII leakage)
    """
    queryset = ContactInquiry.objects.all().order_by('-id')
    serializer_class = ContactInquirySerializer
    permission_classes = [IsContactManagerOrSubmitOnly]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

        inquiry = serializer.save(recipient_email='bipronathsaha@gmail.com')

        # Attempt sending through Django email if SMTP is configured
        try:
            from django.core.mail import send_mail
            email_subject = f"[FolioVerse Contact] New inquiry from {inquiry.name}"
            email_body = f"Hello Authority,\n\nName: {inquiry.name}\nEmail: {inquiry.email}\nContact: {inquiry.contact}\n\nMessage:\n{inquiry.message}\n\n---\nSent via FolioVerse Contact Form"
            send_mail(
                email_subject,
                email_body,
                inquiry.email,
                ['bipronathsaha@gmail.com'],
                fail_silently=True
            )
        except Exception:
            pass

        return Response(
            {
                "success": True,
                "message": "Your message has been successfully received and routed to bipronathsaha@gmail.com",
                "inquiry": serializer.data
            },
            status=status.HTTP_201_CREATED
        )

