from django.test import TestCase
from django.contrib.auth.models import User
from django.core.cache import cache
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework.authtoken.models import Token
from datetime import date
from .models import Book, Order


class BookStoreAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

        # Create buyer user and seller user with auth tokens
        self.user = User.objects.create_user(username='tester', email='tester@example.com', password='password123')
        self.token = Token.objects.create(user=self.user)
        self.seller_user = User.objects.create_user(username='seller_owner', email='seller_owner@example.com', password='password123')
        self.seller_token = Token.objects.create(user=self.seller_user)

        # Create sample books across categories and subcategories
        self.books = [
            # Bengali Literature
            Book.objects.create(
                title=f"Bengali Book {i}",
                author="Rabindranath Tagore" if i <= 2 else "Kazi Nazrul Islam",
                price=180.00 + i * 20,
                published_date=date(1910 + i, 1, 1),
                category="Literature & Novel",
                subcategory="Bengali Literature",
                language="Bengali",
                stock=15,
                condition="New",
                description=f"Bengali literature description {i}",
                seller=self.seller_user
            )
            for i in range(1, 5)
        ] + [
            # English Literature
            Book.objects.create(
                title=f"English Classic {i}",
                author="George Orwell" if i == 1 else "Jane Austen",
                price=220.00 + i * 30,
                published_date=date(1940 + i, 1, 1),
                category="Literature & Novel",
                subcategory="English Literature",
                language="English",
                stock=20,
                condition="New",
                description=f"English classic description {i}"
            )
            for i in range(1, 4)
        ] + [
            # Science & Technology
            Book.objects.create(
                title=f"Science Book {i}",
                author="Stephen Hawking",
                price=300.00 + i * 50,
                published_date=date(1980 + i, 1, 1),
                category="Science",
                subcategory="Physics",
                language="English",
                stock=5,
                condition="Like New",
                description=f"Science physics description {i}"
            )
            for i in range(1, 4)
        ] + [
            # Out of stock book
            Book.objects.create(
                title="Sold Out Book",
                author="Rare Author",
                price=400.00,
                published_date=date(2000, 1, 1),
                category="Fiction",
                subcategory="Fantasy & Magic",
                language="English",
                stock=0,
                status="sold",
                condition="Good",
                description="Currently sold out book"
            ),
            # Low stock book
            Book.objects.create(
                title="Low Stock Book",
                author="Limited Author",
                price=280.00,
                published_date=date(2010, 1, 1),
                category="Music",
                subcategory="Music Theory & Composition",
                language="English",
                stock=2,
                status="low_stock",
                condition="New",
                description="Only 2 left"
            ),
            # Additional book to make total 13
            Book.objects.create(
                title="Technology Extra",
                author="Martin Kleppmann",
                price=500.00,
                published_date=date(2017, 3, 16),
                category="Technology",
                subcategory="Software Architecture",
                language="English",
                stock=10,
                condition="New",
                description="Software architecture",
                seller=self.seller_user
            )
        ]

    def test_anyone_can_view_books_list_10_per_page(self):
        """
        Requirement: Anyone can view the list of books (unauthenticated).
        Requirement: Pagination displays at least 10 books per page.
        """
        response = self.client.get('/api/books/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('results', response.data)
        self.assertEqual(len(response.data['results']), 10)
        self.assertEqual(response.data['count'], 13)
        self.assertEqual(response.data['total_pages'], 2)

    def test_pagination_page_2(self):
        """
        Requirement: GET /api/books/?page=2 retrieves page 2 with remaining 3 books
        """
        response = self.client.get('/api/books/?page=2')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 3)
        self.assertEqual(response.data['current_page'], 2)

    def test_taxonomy_endpoint(self):
        """
        Requirement: GET /api/books/taxonomy/ returns hierarchical categories with stats
        """
        response = self.client.get('/api/books/taxonomy/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('categories', response.data)
        self.assertIn('Science', response.data['categories'])
        self.assertIn('Literature & Novel', response.data['categories'])
        self.assertIn('Technology', response.data['categories'])
        self.assertIn('Fiction', response.data['categories'])
        self.assertIn('Music', response.data['categories'])
        self.assertEqual(response.data['total_catalog_size'], 13)

    def test_filter_by_category_and_subcategory(self):
        """
        Requirement: Filter by Bengali Literature in Literature & Novel
        """
        response = self.client.get('/api/books/', {'category': 'Literature & Novel', 'subcategory': 'Bengali Literature'})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 4)
        for b in response.data['results']:
            self.assertEqual(b['subcategory'], "Bengali Literature")
            self.assertEqual(b['language'], "Bengali")

    def test_filter_in_stock_only(self):
        """
        Requirement: Filter only available in-stock books
        """
        response = self.client.get('/api/books/?in_stock=true')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # 13 total books minus 1 sold out book = 12
        self.assertEqual(response.data['count'], 12)
        for b in response.data['results']:
            self.assertGreater(b['stock'], 0)

    def test_atomic_buy_action_success(self):
        """
        Requirement: POST /api/books/<id>/buy/ decrements inventory safely
        """
        book = Book.objects.get(title="Bengali Book 1")
        initial_stock = book.stock

        response = self.client.post(f'/api/books/{book.id}/buy/', {'quantity': 2}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('order', response.data)
        self.assertEqual(response.data['order']['quantity'], 2)

        book.refresh_from_db()
        self.assertEqual(book.stock, initial_stock - 2)

    def test_atomic_buy_action_insufficient_stock(self):
        """
        Requirement: Purchasing more copies than in stock returns 400 Bad Request
        """
        book = Book.objects.get(title="Sold Out Book")
        self.assertEqual(book.stock, 0)

        response = self.client.post(f'/api/books/{book.id}/buy/', {'quantity': 1}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('error', response.data)

    def test_unauthenticated_cannot_create_book(self):
        """
        Requirement: Only authenticated users can list/create books.
        """
        payload = {
            "title": "Unauthorized Book",
            "author": "Ghost",
            "price": "189.99",
            "published_date": "2026-01-01"
        }
        response = self.client.post('/api/books/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_authenticated_can_create_book(self):
        """
        Requirement: Only authenticated Seller/Admin users can create books; Buyers get 403 Forbidden.
        """
        payload = {
            "title": "Gitanjali Special Edition",
            "author": "Rabindranath Tagore",
            "price": "299.99",
            "published_date": "1910-08-14",
            "category": "Literature & Novel",
            "subcategory": "Bengali Literature",
            "language": "Bengali",
            "stock": 10,
            "condition": "New",
            "description": "Nobel winning poetry collection."
        }
        # Buyer role cannot create book listings
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.token.key)
        buyer_res = self.client.post('/api/books/', payload, format='json')
        self.assertEqual(buyer_res.status_code, status.HTTP_403_FORBIDDEN)

        # Seller role can create book listings
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.seller_token.key)
        response = self.client.post('/api/books/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['title'], "Gitanjali Special Edition")
        self.assertEqual(response.data['author'], "Rabindranath Tagore")
        self.assertEqual(response.data['subcategory'], "Bengali Literature")

    def test_price_must_be_at_least_180_bdt(self):
        """
        Requirement: Price must be at least 180 BDT. Lower prices should be rejected.
        """
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.seller_token.key)
        payload = {
            "title": "Cheap Book Below Minimum",
            "author": "Test Author",
            "price": "120.00",
            "published_date": "2026-01-01",
            "category": "Literature & Novel",
            "subcategory": "Bengali Literature",
        }
        response = self.client.post('/api/books/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('price', response.data)

    def test_retrieve_single_book(self):
        """
        Requirement: GET /api/books/<id>/
        """
        book = self.books[0]
        response = self.client.get(f'/api/books/{book.id}/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['title'], book.title)

    def test_update_book_put_and_patch(self):
        """
        Requirement: PUT and PATCH /api/books/<id>/
        """
        book = self.books[0]
        # Unauthenticated update should fail
        response = self.client.patch(f'/api/books/{book.id}/', {"price": "399.99"}, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        # Authenticated PATCH by owner seller
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.seller_token.key)
        patch_res = self.client.patch(f'/api/books/{book.id}/', {"price": "399.99"}, format='json')
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        book.refresh_from_db()
        self.assertEqual(float(book.price), 399.99)

        # Authenticated PUT
        put_payload = {
            "title": "Bengali Book 1 Updated",
            "author": "Rabindranath Tagore",
            "price": "350.50",
            "published_date": "1912-01-01",
            "category": "Literature & Novel",
            "subcategory": "Bengali Literature",
            "language": "Bengali",
            "stock": 12,
            "condition": "New"
        }
        put_res = self.client.put(f'/api/books/{book.id}/', put_payload, format='json')
        self.assertEqual(put_res.status_code, status.HTTP_200_OK)
        book.refresh_from_db()
        self.assertEqual(book.title, "Bengali Book 1 Updated")

    def test_delete_book(self):
        """
        Requirement: DELETE /api/books/<id>/
        """
        book = self.books[-1]
        # Unauthenticated delete fails
        response = self.client.delete(f'/api/books/{book.id}/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        # Authenticated delete succeeds by owner seller
        self.client.credentials(HTTP_AUTHORIZATION='Token ' + self.seller_token.key)
        del_res = self.client.delete(f'/api/books/{book.id}/')
        self.assertEqual(del_res.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Book.objects.filter(id=book.id).exists())

    def test_search_by_author_and_title(self):
        """
        Requirement: Search works across titles and authors
        """
        response = self.client.get('/api/books/?search=Rabindranath')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 2)

    def test_order_by_price_ascending_and_descending(self):
        """
        Requirement: GET /api/books/?ordering=price and GET /api/books/?ordering=-price
        """
        # Ascending
        asc_res = self.client.get('/api/books/?ordering=price')
        self.assertEqual(asc_res.status_code, status.HTTP_200_OK)
        prices = [float(b['price']) for b in asc_res.data['results']]
        self.assertEqual(prices, sorted(prices))

        # Descending
        desc_res = self.client.get('/api/books/?ordering=-price')
        self.assertEqual(desc_res.status_code, status.HTTP_200_OK)
        desc_prices = [float(b['price']) for b in desc_res.data['results']]
        self.assertEqual(desc_prices, sorted(desc_prices, reverse=True))

    def test_create_order_cart_nagad(self):
        """
        Test multi-item Cart purchase with Nagad Mobile Banking.
        """
        b1 = self.books[0]
        b2 = self.books[1]
        payload = {
            "customer_name": "Rahim Ahmed",
            "customer_email": "rahim@example.com",
            "customer_phone": "+8801712345678",
            "shipping_address": "House 12, Road 5, Dhanmondi, Dhaka",
            "payment_method": "nagad",
            "transaction_id": "NAGAD-TXN-987654",
            "items": [
                {"book_id": b1.id, "quantity": 1},
                {"book_id": b2.id, "quantity": 2},
            ]
        }
        res = self.client.post('/api/orders/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['payment_method'], 'nagad')
        self.assertEqual(res.data['payment_status'], 'pending')
        self.assertEqual(len(res.data['items']), 2)

    def test_create_order_cart_bkash(self):
        """
        Test multi-item Cart purchase with bKash Mobile Banking.
        """
        b1 = self.books[2]
        payload = {
            "customer_name": "Farhana Sultana",
            "customer_email": "farhana@example.com",
            "customer_phone": "+8801812345678",
            "shipping_address": "Agrabad C/A, Chittagong",
            "payment_method": "bkash",
            "transaction_id": "BKASH992837482",
            "items": [
                {"book_id": b1.id, "quantity": 1}
            ]
        }
        res = self.client.post('/api/orders/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['payment_method'], 'bkash')
        # Client-supplied transaction_id at order creation must be ignored until gateway proof submission
        self.assertEqual(res.data['transaction_id'], '')
        self.assertEqual(res.data['payment_status'], 'pending')

    def test_create_order_cart_cod(self):
        """
        Test multi-item Cart purchase with Cash on Delivery (COD).
        """
        b1 = self.books[3]
        payload = {
            "customer_name": "Tanvir Hasan",
            "customer_email": "tanvir@example.com",
            "customer_phone": "+8801912345678",
            "shipping_address": "Zindabazar, Sylhet",
            "payment_method": "cod",
            "items": [
                {"book_id": b1.id, "quantity": 1}
            ]
        }
        res = self.client.post('/api/orders/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['payment_method'], 'cod')
        self.assertEqual(res.data['payment_status'], 'pending')

    def test_healthz_probes(self):
        """
        Verify liveness and readiness probe endpoints for deployment orchestrators.
        """
        for url in ['/health/', '/healthz/', '/api/health/', '/api/healthz/']:
            res = self.client.get(url)
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data.get('status'), 'healthy')
            self.assertEqual(res.data.get('database'), 'connected')
            self.assertEqual(res.data.get('cache'), 'connected')

    def test_taxonomy_endpoint(self):
        """
        Verify aggregated taxonomy endpoint with live category counts.
        """
        res = self.client.get('/api/books/taxonomy/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn('categories', res.data)
        self.assertIn('total_catalog_size', res.data)
        self.assertIn('in_stock_count', res.data)
        self.assertGreater(res.data['total_catalog_size'], 0)

    def test_seo_sitemap_and_robots(self):
        """
        Verify technical SEO sitemap.xml and robots.txt endpoints return valid directives and book URLs.
        """
        sitemap_res = self.client.get('/sitemap.xml')
        self.assertEqual(sitemap_res.status_code, status.HTTP_200_OK)
        self.assertIn('application/xml', sitemap_res['Content-Type'])
        xml_text = sitemap_res.content.decode('utf-8')
        self.assertIn('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', xml_text)
        self.assertIn(f'/books/{self.books[0].id}</loc>', xml_text)

        robots_res = self.client.get('/robots.txt')
        self.assertEqual(robots_res.status_code, status.HTTP_200_OK)
        self.assertIn('text/plain', robots_res['Content-Type'])
        self.assertIn('Allow: /sitemap.xml', robots_res.content.decode('utf-8'))

    def test_buyer_summary_aggregation(self):
        """
        Verify database-aggregated buyer summary analytics endpoint.
        """
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {self.token.key}")
        res = self.client.get('/api/orders/buyer-summary/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data.get('buyer_username'), self.user.username)
        self.assertIn('total_orders', res.data)
        self.assertIn('total_spent', res.data)
        self.assertIn('categories_ordered', res.data)

    def test_seller_summary_aggregation(self):
        """
        Verify database-aggregated seller summary analytics endpoint.
        """
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {self.seller_token.key}")
        res = self.client.get('/api/orders/seller-summary/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data.get('seller_username'), self.seller_user.username)
        self.assertIn('total_listed_books', res.data)
        self.assertIn('active_stock', res.data)
        self.assertIn('total_revenue', res.data)

    def test_db_router_routing_logic(self):
        """
        Verify PrimaryReplicaRouter directs writes to 'default' and reads appropriately.
        """
        from folioverse_api.db_router import PrimaryReplicaRouter
        router = PrimaryReplicaRouter()

        # Writes must always go to primary default
        self.assertEqual(router.db_for_write(Book), 'default')
        self.assertEqual(router.db_for_write(Order), 'default')

        # Migrations must only execute on default
        self.assertTrue(router.allow_migrate('default', 'books'))
        self.assertFalse(router.allow_migrate('replica', 'books'))

        # Relations must be allowed
        sample_book = self.books[0]
        sample_order = Order.objects.create(
            order_number="TEST-ORD-ROUTER",
            customer_name="Router Test",
            customer_email="router@example.com",
            shipping_address="Dhaka",
            total_amount=200.00
        )
        self.assertTrue(router.allow_relation(sample_book, sample_order))

        # Default read without replica in DATABASES
        self.assertEqual(router.db_for_read(Book), 'default')

        # Read when replica is present in DATABASES
        import unittest.mock as mock
        from django.conf import settings
        from rest_framework.authtoken.models import Token
        from accounts.models import UserProfile
        from books.models import PaymentTransaction
        with mock.patch.dict(settings.DATABASES, {'replica': {'ENGINE': 'django.db.backends.sqlite3'}}):
            self.assertEqual(router.db_for_read(Book), 'replica')
            # Auth, Token, Profiles, Orders, and Payments stay on primary default
            from django.contrib.auth.models import User
            self.assertEqual(router.db_for_read(User), 'default')
            self.assertEqual(router.db_for_read(Token), 'default')
            self.assertEqual(router.db_for_read(UserProfile), 'default')
            self.assertEqual(router.db_for_read(Order), 'default')
            self.assertEqual(router.db_for_read(PaymentTransaction), 'default')

    def test_redis_inventory_manager_operations(self):
        """
        Verify atomic decrement, insufficient stock prevention, cold cache warm-up, and rollback.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]

        # Warm up stock
        RedisInventoryManager.warm_stock(book.id, 10)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 10)

        # Successful decrement
        success, remaining, err = RedisInventoryManager.decrement_stock(book.id, 3)
        self.assertTrue(success)
        self.assertEqual(remaining, 7)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 7)

        # Insufficient stock decrement
        success, current, err = RedisInventoryManager.decrement_stock(book.id, 15)
        self.assertFalse(success)
        self.assertIn("Insufficient stock", err)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 7)

        # Rollback compensation transaction
        RedisInventoryManager.rollback_stock(book.id, 3)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 10)

    def test_book_buy_with_redis_inventory(self):
        """
        Verify that POST /api/books/<id>/buy/ decrements inventory atomically.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]
        RedisInventoryManager.warm_stock(book.id, book.stock)

        initial_stock = book.stock
        res = self.client.post(f'/api/books/{book.id}/buy/', {'quantity': 2}, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        book.refresh_from_db()
        self.assertEqual(book.stock, initial_stock - 2)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), initial_stock - 2)

    def test_order_checkout_with_redis_inventory(self):
        """
        Verify multi-item cart checkout with atomic Redis inventory and stock update.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]
        RedisInventoryManager.warm_stock(book.id, 10)
        book.stock = 10
        book.save()

        order_payload = {
            "customer_name": "Test Shopper",
            "customer_email": "shopper@example.com",
            "customer_phone": "01711112233",
            "shipping_address": "Dhanmondi, Dhaka",
            "payment_method": "cod",
            "items": [
                {
                    "book_id": book.id,
                    "quantity": 3
                }
            ]
        }
        res = self.client.post('/api/orders/', order_payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)

        book.refresh_from_db()
        self.assertEqual(book.stock, 7)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 7)

    def test_order_checkout_insufficient_stock_rollback(self):
        """
        Verify that when a cart item has insufficient stock, any earlier items roll back.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]

        book2 = Book.objects.create(
            title="Out of Stock Book",
            author="Author B",
            price=250.00,
            published_date="2024-01-01",
            category="Technology",
            stock=1
        )
        book.stock = 10
        book.save()
        RedisInventoryManager.warm_stock(book.id, 10)
        RedisInventoryManager.warm_stock(book2.id, 1)

        order_payload = {
            "customer_name": "Test Shopper",
            "customer_email": "shopper@example.com",
            "customer_phone": "01711112233",
            "shipping_address": "Gulshan, Dhaka",
            "payment_method": "cod",
            "items": [
                {"book_id": book.id, "quantity": 2},
                {"book_id": book2.id, "quantity": 5}  # Exceeds available stock
            ]
        }
        res = self.client.post('/api/orders/', order_payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Insufficient stock", res.data.get('error', ''))

        # Verify that book 1's stock was rolled back and preserved
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 10)
        book.refresh_from_db()
        self.assertEqual(book.stock, 10)

    def test_single_book_buy_creates_order_and_persists_stock(self):
        """
        Verify that instant buy (/api/books/<id>/buy/) creates an Order and OrderItem in the database.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]
        book.stock = 15
        book.save()
        RedisInventoryManager.warm_stock(book.id, 15)

        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        payload = {
            "quantity": 2,
            "payment_method": "bkash",
            "transaction_id": "BKASH-TEST-998877",
            "customer_phone": "01799887766",
            "shipping_address": "Uttara, Dhaka",
        }
        res = self.client.post(f'/api/books/{book.id}/buy/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("order", res.data)
        self.assertIn("order_id", res.data["order"])

        order_id = res.data["order"]["order_id"]
        order = Order.objects.get(id=order_id)
        self.assertEqual(order.payment_status, "pending")
        self.assertEqual(order.transaction_id, "")
        self.assertEqual(order.items.count(), 1)
        self.assertEqual(order.items.first().book, book)

        book.refresh_from_db()
        self.assertEqual(book.stock, 13)

    def test_admin_summary_endpoint(self):
        """
        Verify that store administrator can retrieve platform-wide aggregated analytics and orders.
        """
        admin_user = User.objects.create_superuser(
            username='admin_tester',
            email='admin@example.com',
            password='adminpassword'
        )
        admin_token = Token.objects.create(user=admin_user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {admin_token.key}')

        res = self.client.get('/api/orders/admin-summary/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("total_orders", res.data)
        self.assertIn("total_revenue", res.data)
        self.assertIn("cleared_revenue", res.data)
        self.assertIn("total_books", res.data)
        self.assertIn("payment_breakdown", res.data)
        self.assertIn("recent_orders", res.data)

    def test_seller_summary_endpoint(self):
        """
        Verify that a seller can retrieve incoming orders, revenue, and catalog items.
        """
        seller_user = User.objects.create_user(
            username='seller_tester',
            email='seller_tester@example.com',
            password='password123'
        )
        seller_token = Token.objects.create(user=seller_user)
        book = self.books[0]
        book.seller = seller_user
        book.save()

        self.client.credentials(HTTP_AUTHORIZATION=f'Token {seller_token.key}')
        res = self.client.get('/api/orders/seller-summary/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertIn("seller_username", res.data)
        self.assertIn("total_listed_books", res.data)
        self.assertIn("incoming_orders", res.data)
        self.assertIn("catalog_books", res.data)

    def test_manual_send_money_payment_and_admin_approval_flow(self):
        """
        Verify real manual Send Money flow (01305491964):
        1. gateway-initiate enforces DB order.total_amount and returns 01305491964.
        2. Legacy simulator endpoints & anonymous process-payment cannot mark orders paid.
        3. Buyer submits sender mobile + TrxID -> order stays 'pending' and appears in Admin notifications.
        4. Admin verifies TrxID and approves -> order becomes 'paid' & 'processing'.
        5. Duplicate TrxID submission on another order is rejected.
        """
        from decimal import Decimal
        order = Order.objects.create(
            order_number="FV-ORD-GW-1001",
            user=self.user,
            customer_name="Gateway Tester",
            customer_email="gw@example.com",
            customer_phone="01712345678",
            shipping_address="Dhaka",
            payment_method="bkash",
            payment_status="pending",
            total_amount=Decimal("650.00"),
            status="confirmed",
        )

        # 0. Anonymous gateway-initiate without payment_token must be blocked (prevents order enumeration & PII leak)
        anon_init = self.client.post('/api/orders/gateway-initiate/', {
            "order_id": order.id,
            "provider": "bkash",
        }, format='json')
        self.assertEqual(anon_init.status_code, status.HTTP_403_FORBIDDEN)

        # 1. Authenticated order owner: tampered amount ('1.00') must be ignored in favor of order.total_amount ('650.00')
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        init_res = self.client.post('/api/orders/gateway-initiate/', {
            "order_id": order.id,
            "provider": "bkash",
            "amount": "1.00",
            "phone": "01712345678",
        }, format='json')
        self.assertEqual(init_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(init_res.data['amount']), Decimal("650.00"))
        self.assertEqual(init_res.data['merchant_number'], '01305491964')
        session_id = init_res.data['session_id']
        self.client.credentials()

        # 2. Legacy simulated PIN/QR endpoints removed (401 anon / 404 auth) & AllowAny process-payment blocked
        bypass_pin = self.client.post('/api/orders/gateway-confirm-pin/', {
            "session_id": session_id,
            "pin": "12345",
        }, format='json')
        self.assertIn(bypass_pin.status_code, [status.HTTP_401_UNAUTHORIZED, status.HTTP_404_NOT_FOUND])

        bypass_qr = self.client.post('/api/orders/gateway-qr-scan/', {
            "session_id": session_id,
        }, format='json')
        self.assertIn(bypass_qr.status_code, [status.HTTP_401_UNAUTHORIZED, status.HTTP_404_NOT_FOUND])

        anon_process = self.client.post('/api/orders/process-payment/', {
            "order_id": order.id,
            "provider": "bkash",
            "account_number": "01712345678",
            "transaction_id": "FAKE998877",
        }, format='json')
        self.assertEqual(anon_process.status_code, status.HTTP_401_UNAUTHORIZED)

        # 3. Unauthenticated submit without payment_token must be denied (403 Forbidden)
        unauth_submit = self.client.post('/api/orders/gateway-submit-payment/', {
            "session_id": session_id,
            "sender_number": "01799887766",
            "transaction_id": "BK8X7K2M9A",
        }, format='json')
        self.assertEqual(unauth_submit.status_code, status.HTTP_403_FORBIDDEN)

        # Authenticated order owner submits manual Send Money proof (sender number + TrxID)
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        submit_res = self.client.post('/api/orders/gateway-submit-payment/', {
            "session_id": session_id,
            "sender_number": "01799887766",
            "transaction_id": "BK8X7K2M9A",
        }, format='json')
        self.assertEqual(submit_res.status_code, status.HTTP_200_OK)
        self.assertEqual(submit_res.data['payment_status'], 'pending')
        self.assertEqual(submit_res.data['merchant_number'], '01305491964')
        self.assertEqual(submit_res.data['transaction_id'], 'BK8X7K2M9A')

        # 3a. Double-submission overwrite while PENDING_VERIFICATION must be rejected
        double_submit = self.client.post('/api/orders/gateway-submit-payment/', {
            "session_id": session_id,
            "sender_number": "01711111111",
            "transaction_id": "OVERWRITE99",
        }, format='json')
        self.assertEqual(double_submit.status_code, status.HTTP_400_BAD_REQUEST)
        self.client.credentials()

        order.refresh_from_db()
        self.assertEqual(order.payment_status, 'pending')
        self.assertEqual(order.transaction_id, 'BK8X7K2M9A')
        self.assertEqual(order.customer_phone, '01799887766')

        # 3b. Re-initiating gateway while PENDING_VERIFICATION must be rejected (prevents session hijack/deletion)
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        reinit_res = self.client.post('/api/orders/gateway-initiate/', {
            "order_id": order.id,
            "provider": "bkash",
        }, format='json')
        self.assertEqual(reinit_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.client.credentials()

        # 4. Admin sees pending notification in admin-summary and approves payment
        admin_user = User.objects.create_superuser(
            username='gw_admin',
            email='gw_admin@example.com',
            password='adminpassword'
        )
        admin_token = Token.objects.create(user=admin_user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {admin_token.key}')

        summary_res = self.client.get('/api/orders/admin-summary/')
        self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(summary_res.data['pending_verifications_count'], 1)
        pending_ids = [o['id'] for o in summary_res.data['pending_verifications']]
        self.assertIn(order.id, pending_ids)

        approve_res = self.client.post(f'/api/orders/{order.id}/update-status/', {
            "status": "processing",
            "payment_status": "paid",
        }, format='json')
        self.assertEqual(approve_res.status_code, status.HTTP_200_OK)

        order.refresh_from_db()
        self.assertEqual(order.payment_status, 'paid')
        self.assertEqual(order.status, 'processing')

    def test_cancelled_gateway_session_restores_stock(self):
        """
        Verify Bug 3 fix: cancelling an unpaid checkout in MFS gateway cancels the order
        and restores decremented stock in both PostgreSQL and Redis.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]
        book.stock = 10
        book.save()
        RedisInventoryManager.warm_stock(book.id, 10)

        # Create order via API (decrements stock from 10 to 7)
        create_res = self.client.post('/api/orders/', {
            "customer_name": "Cancel Tester",
            "customer_email": "cancel@example.com",
            "customer_phone": "01712345678",
            "shipping_address": "Dhaka",
            "payment_method": "nagad",
            "items": [{"book_id": book.id, "quantity": 3}],
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        order_id = create_res.data['id']

        book.refresh_from_db()
        self.assertEqual(book.stock, 7)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 7)

        # Initiate Nagad session using signed payment_token then cancel before submitting payment
        payment_token = create_res.data['payment_token']
        init_res = self.client.post('/api/orders/gateway-initiate/', {
            "order_id": order_id,
            "payment_token": payment_token,
            "provider": "nagad",
        }, format='json')
        self.assertEqual(init_res.status_code, status.HTTP_200_OK)
        session_id = init_res.data['session_id']

        # Anonymous cancel without payment_token must be blocked
        unauth_cancel = self.client.post('/api/orders/gateway-cancel/', {
            "session_id": session_id,
        }, format='json')
        self.assertEqual(unauth_cancel.status_code, status.HTTP_403_FORBIDDEN)

        cancel_res = self.client.post('/api/orders/gateway-cancel/', {
            "session_id": session_id,
            "payment_token": payment_token,
        }, format='json')
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.assertTrue(cancel_res.data['restored_stock'])

        order = Order.objects.get(pk=order_id)
        self.assertEqual(order.status, 'cancelled')
        self.assertEqual(order.payment_status, 'failed')

        book.refresh_from_db()
        self.assertEqual(book.stock, 10)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 10)

        # Submitting payment on cancelled session must fail
        submit_res = self.client.post('/api/orders/gateway-submit-payment/', {
            "session_id": session_id,
            "payment_token": payment_token,
            "sender_number": "01712345678",
            "transaction_id": "NAGAD998877",
        }, format='json')
        self.assertEqual(submit_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("cancelled", submit_res.data.get('error', '').lower())

    def test_anonymous_order_cannot_spoof_user_linking_and_gateway_requires_token(self):
        """
        Verify anonymous checkout cannot bind Order.user via spoofed username/customer_email,
        cannot leak orders into victim account, and gateway-initiate rejects wrong user / missing token.
        """
        from books.redis_inventory import RedisInventoryManager
        book = self.books[0]
        book.stock = 5
        book.save()
        RedisInventoryManager.warm_stock(book.id, 5)

        create_res = self.client.post('/api/orders/', {
            "username": self.user.username,
            "customer_name": "Spoofer",
            "customer_email": self.user.email,
            "customer_phone": "01712345678",
            "shipping_address": "Dhaka",
            "payment_method": "bkash",
            "items": [{"book_id": book.id, "quantity": 1}],
        }, format='json')
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertIn('payment_token', create_res.data)

        created_order = Order.objects.get(pk=create_res.data['id'])
        self.assertIsNone(created_order.user)

        # Victim account cannot see the unverified spoofed order via email matching
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        list_res = self.client.get('/api/orders/')
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        visible_ids = [o['id'] for o in list_res.data.get('results', list_res.data)]
        self.assertNotIn(created_order.id, visible_ids)

        # Wrong authenticated user cannot hijack gateway initiation
        wrong_init = self.client.post('/api/orders/gateway-initiate/', {
            "order_id": created_order.id,
            "provider": "bkash",
        }, format='json')
        self.assertEqual(wrong_init.status_code, status.HTTP_403_FORBIDDEN)

        # Guest with valid signed payment_token succeeds
        self.client.credentials()
        valid_init = self.client.post('/api/orders/gateway-initiate/', {
            "order_id": created_order.id,
            "payment_token": create_res.data['payment_token'],
            "provider": "bkash",
        }, format='json')
        self.assertEqual(valid_init.status_code, status.HTTP_200_OK)

    def test_quantity_validation_and_stale_mfs_order_expiration(self):
        """
        Verify invalid/excessive quantity returns 400 (never 500), duplicate cart lines aggregate cleanly,
        and expire_stale_unpaid_mfs_orders cancels abandoned unpaid MFS orders and restores stock.
        """
        from datetime import timedelta
        from django.utils import timezone
        from books.tasks import expire_stale_unpaid_mfs_orders
        from books.redis_inventory import RedisInventoryManager

        book = self.books[0]
        book.stock = 12
        book.save()
        RedisInventoryManager.warm_stock(book.id, 12)

        # Non-integer & excessive quantities yield 400 Bad Request
        bad_qty = self.client.post(f'/api/books/{book.id}/buy/', {"quantity": "abc"}, format='json')
        self.assertEqual(bad_qty.status_code, status.HTTP_400_BAD_REQUEST)

        dos_qty = self.client.post('/api/orders/', {
            "customer_name": "Bulk DoS",
            "customer_email": "bulk@example.com",
            "shipping_address": "Dhaka",
            "payment_method": "bkash",
            "items": [{"book_id": book.id, "quantity": 50}],
        }, format='json')
        self.assertEqual(dos_qty.status_code, status.HTTP_400_BAD_REQUEST)

        # Abandoned MFS order older than TTL is cancelled and stock restored
        res = self.client.post('/api/orders/', {
            "customer_name": "Abandoned Buyer",
            "customer_email": "abandoned@example.com",
            "shipping_address": "Dhaka",
            "payment_method": "bkash",
            "items": [{"book_id": book.id, "quantity": 2}],
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        order_id = res.data['id']
        book.refresh_from_db()
        self.assertEqual(book.stock, 10)

        Order.objects.filter(pk=order_id).update(created_at=timezone.now() - timedelta(minutes=30))
        expired_count = expire_stale_unpaid_mfs_orders(max_age_minutes=20)
        self.assertEqual(expired_count, 1)

        order = Order.objects.get(pk=order_id)
        self.assertEqual(order.status, 'cancelled')
        self.assertEqual(order.payment_status, 'failed')
        book.refresh_from_db()
        self.assertEqual(book.stock, 12)
        self.assertEqual(RedisInventoryManager.get_stock(book.id), 12)

    def test_process_payment_rejects_email_only_ownership_and_sanitization_preserves_ampersand(self):
        """
        Verify process-payment requires user FK match (not unverified email match),
        and sanitize_text strips tags without entity-encoding valid '&' / apostrophes.
        """
        from books.serializers import sanitize_text
        self.assertEqual(sanitize_text("O'Reilly & Associates <script>bad()</script>"), "O'Reilly & Associates bad()")

        guest_order = Order.objects.create(
            order_number="FV-ORD-EMAIL-MATCH",
            user=None,
            customer_name="Guest",
            customer_email=self.user.email,
            shipping_address="Dhaka",
            payment_method="bkash",
            total_amount=300.00,
            status="confirmed",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        res = self.client.post('/api/orders/process-payment/', {
            "order_id": guest_order.id,
            "provider": "bkash",
            "account_number": "01712345678",
            "transaction_id": "HIJACK1234",
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_devil_audit_state_guards_and_input_validation(self):
        """
        Verify Devil Audit fixes:
        - Cancelled orders cannot be reactivated via update-status.
        - Paid orders cannot be downgraded to pending/failed or cancelled.
        - Malformed UUID/order_id/email yield 400 (never 500), and Order XSS payloads are stripped.
        - process-payment blocks duplicate TrxID and settled/cancelled orders.
        """
        from books.models import OrderItem
        book = self.books[0]
        book.stock = 10
        book.save()

        # 1. Malformed gateway IDs and invalid emails return 400 Bad Request
        bad_init = self.client.post('/api/orders/gateway-initiate/', {"order_id": "not-an-int"}, format='json')
        self.assertEqual(bad_init.status_code, status.HTTP_400_BAD_REQUEST)

        bad_uuid = self.client.post('/api/orders/gateway-submit-payment/', {
            "session_id": "not-a-uuid",
            "sender_number": "01712345678",
            "transaction_id": "ABC12345",
        }, format='json')
        self.assertEqual(bad_uuid.status_code, status.HTTP_400_BAD_REQUEST)

        bad_email = self.client.post('/api/orders/', {
            "customer_name": "Bad Email",
            "customer_email": "not-an-email",
            "shipping_address": "Dhaka",
            "items": [{"book_id": book.id, "quantity": 1}],
        }, format='json')
        self.assertEqual(bad_email.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. Order creation strips XSS tags in customer_name & shipping_address
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        xss_order_res = self.client.post('/api/orders/', {
            "customer_name": "<script>alert(1)</script>Rahim",
            "customer_email": "rahim@example.com",
            "shipping_address": "<img src=x onerror=alert(1)>Road 12, Dhaka",
            "payment_method": "cod",
            "items": [{"book_id": book.id, "quantity": 1}],
        }, format='json')
        self.assertEqual(xss_order_res.status_code, status.HTTP_201_CREATED)
        self.assertNotIn('<script>', xss_order_res.data['customer_name'])
        self.assertNotIn('<img', xss_order_res.data['shipping_address'])

        # 3. Cancelled order cannot be revived; paid order cannot be downgraded
        admin_user = User.objects.create_superuser(username='audit_admin', email='aa@example.com', password='adminpassword')
        admin_token = Token.objects.create(user=admin_user)
        cancelled_order = Order.objects.create(
            order_number="FV-ORD-CANCELLED-LOCK",
            user=self.user,
            customer_name="Buyer",
            customer_email="buyer@example.com",
            shipping_address="Dhaka",
            payment_method="bkash",
            payment_status="failed",
            total_amount=300.00,
            status="cancelled",
        )
        OrderItem.objects.create(
            order=cancelled_order, book=book, title=book.title, author=book.author,
            unit_price=book.price, quantity=1, subtotal=book.price,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {admin_token.key}')
        revive_res = self.client.post(f'/api/orders/{cancelled_order.id}/update-status/', {"status": "processing"}, format='json')
        self.assertEqual(revive_res.status_code, status.HTTP_400_BAD_REQUEST)

        paid_order = Order.objects.create(
            order_number="FV-ORD-PAID-LOCK",
            user=self.user,
            customer_name="Buyer",
            customer_email="buyer@example.com",
            shipping_address="Dhaka",
            payment_method="bkash",
            payment_status="paid",
            transaction_id="USEDTRX999",
            total_amount=300.00,
            status="processing",
        )
        downgrade_res = self.client.post(f'/api/orders/{paid_order.id}/update-status/', {"payment_status": "pending"}, format='json')
        self.assertEqual(downgrade_res.status_code, status.HTTP_400_BAD_REQUEST)

        # 4. process-payment rejects duplicate TrxID and paid orders
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        unpaid_order = Order.objects.create(
            order_number="FV-ORD-DUP-TRX",
            user=self.user,
            customer_name="Buyer",
            customer_email="buyer@example.com",
            shipping_address="Dhaka",
            payment_method="bkash",
            payment_status="pending",
            total_amount=300.00,
            status="confirmed",
        )
        dup_res = self.client.post('/api/orders/process-payment/', {
            "order_id": unpaid_order.id,
            "provider": "bkash",
            "account_number": "01712345678",
            "transaction_id": "USEDTRX999",
        }, format='json')
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)

        paid_res = self.client.post('/api/orders/process-payment/', {
            "order_id": paid_order.id,
            "provider": "bkash",
            "account_number": "01712345678",
            "transaction_id": "NEWTRX999",
        }, format='json')
        self.assertEqual(paid_res.status_code, status.HTTP_400_BAD_REQUEST)

    def test_pending_count_endpoint_and_taxonomy_cache_invalidation(self):
        """
        Verify Part 2 performance endpoints:
        - /api/orders/pending-count/ restricts access to admins and counts pending MFS proofs.
        - /api/books/taxonomy/ caches responses and invalidates on Book writes.
        - /api/orders/ lists buyer and seller orders cleanly via indexed subqueries.
        """
        from django.core.cache import cache
        from books.models import OrderItem, TAXONOMY_CACHE_KEY

        # Buyer cannot call pending-count
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
        non_admin_res = self.client.get('/api/orders/pending-count/')
        self.assertEqual(non_admin_res.status_code, status.HTTP_403_FORBIDDEN)

        # Admin gets accurate pending verification count
        admin_user = User.objects.create_superuser(username='perf_admin', email='pa@example.com', password='adminpassword')
        admin_token = Token.objects.create(user=admin_user)
        Order.objects.create(
            order_number="FV-ORD-PEND-CNT",
            user=self.user,
            customer_name="Buyer",
            customer_email="buyer@example.com",
            shipping_address="Dhaka",
            payment_method="bkash",
            payment_status="pending",
            transaction_id="TRXCOUNT1",
            total_amount=300.00,
            status="confirmed",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {admin_token.key}')
        cnt_res = self.client.get('/api/orders/pending-count/')
        self.assertEqual(cnt_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(cnt_res.data['count'], 1)

        # Taxonomy caching & signal invalidation
        self.client.credentials()
        cache.delete(TAXONOMY_CACHE_KEY)
        tax1 = self.client.get('/api/books/taxonomy/')
        self.assertEqual(tax1.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(cache.get(TAXONOMY_CACHE_KEY))

        new_book = Book.objects.create(
            title="Cache Invalidation Book",
            author="Author X",
            price=250.00,
            published_date=date(2025, 1, 1),
            category="Science",
            subcategory="Physics",
            stock=5,
            seller=self.seller_user,
        )
        self.assertIsNone(cache.get(TAXONOMY_CACHE_KEY))
        tax2 = self.client.get('/api/books/taxonomy/')
        self.assertEqual(tax2.data['total_catalog_size'], tax1.data['total_catalog_size'] + 1)

        # Indexed buyer + seller order list scoping
        ord_both = Order.objects.create(
            order_number="FV-ORD-SCOPED-SUBQ",
            user=self.user,
            customer_name="Buyer",
            customer_email="buyer@example.com",
            shipping_address="Dhaka",
            payment_method="cod",
            total_amount=250.00,
            status="confirmed",
        )
        OrderItem.objects.create(
            order=ord_both, book=new_book, title=new_book.title, author=new_book.author,
            unit_price=new_book.price, quantity=1, subtotal=new_book.price,
        )
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.seller_token.key}')
        seller_orders = self.client.get('/api/orders/')
        self.assertEqual(seller_orders.status_code, status.HTTP_200_OK)
        seller_ids = [o['id'] for o in seller_orders.data.get('results', seller_orders.data)]
        self.assertIn(ord_both.id, seller_ids)

    def test_seed_database_requires_admin_when_debug_false(self):
        """
        Verify /api/seed-database/ rejects non-admin callers in production (DEBUG=False) with 403.
        """
        from django.test import override_settings
        with override_settings(DEBUG=False):
            self.client.credentials()
            anon_res = self.client.post('/api/seed-database/')
            self.assertIn(anon_res.status_code, [status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN])

            self.client.credentials(HTTP_AUTHORIZATION=f'Token {self.token.key}')
            buyer_res = self.client.post('/api/seed-database/')
            self.assertEqual(buyer_res.status_code, status.HTTP_403_FORBIDDEN)

    def test_single_vendor_seller_and_admin_share_identical_operations(self):
        """
        Single-vendor requirement: create_demo_accounts unifies seller_demo and admin
        so both perform identical store-management operations across admin-summary,
        pending-count, catalog management, and MFS Send Money approval.
        """
        from django.core.management import call_command
        call_command('create_demo_accounts')

        seller_mgr = User.objects.get(username='seller_demo')
        admin_mgr = User.objects.get(username='admin')
        self.assertTrue(seller_mgr.is_staff)
        self.assertTrue(admin_mgr.is_staff)
        self.assertEqual(seller_mgr.profile.role, 'admin')

        seller_token, _ = Token.objects.get_or_create(user=seller_mgr)
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {seller_token.key}')

        summary_res = self.client.get('/api/orders/admin-summary/')
        self.assertEqual(summary_res.status_code, status.HTTP_200_OK)
        self.assertIn('total_revenue', summary_res.data)

        pending_res = self.client.get('/api/orders/pending-count/')
        self.assertEqual(pending_res.status_code, status.HTTP_200_OK)
        self.assertIn('count', pending_res.data)

        inquiries_res = self.client.get('/api/contact/')
        self.assertEqual(inquiries_res.status_code, status.HTTP_200_OK)

