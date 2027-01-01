from django.test import TestCase
from django.contrib.auth.models import User
from rest_framework.test import APIClient
from rest_framework import status
from rest_framework.authtoken.models import Token


class AccountsAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.register_url = '/api/register/'
        self.login_url = '/api/login/'

    def test_register_user_success(self):
        """
        POST /api/register/
        Anyone can register. Should return token and user details.
        """
        payload = {
            "username": "newuser",
            "email": "newuser@example.com",
            "password": "secretpassword123",
            "password_confirm": "secretpassword123"
        }
        response = self.client.post(self.register_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIn('token', response.data)
        self.assertEqual(response.data['user']['username'], 'newuser')
        self.assertTrue(Token.objects.filter(user__username='newuser').exists())

    def test_register_duplicate_username_fails(self):
        User.objects.create_user(username='existinguser', email='exist@example.com', password='password123')
        payload = {
            "username": "existinguser",
            "email": "diff@example.com",
            "password": "secretpassword123"
        }
        response = self.client.post(self.register_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_success(self):
        """
        POST /api/login/
        Login and obtain an authentication token.
        """
        User.objects.create_user(username='loginuser', email='login@example.com', password='mypassword123')
        payload = {
            "username": "loginuser",
            "password": "mypassword123"
        }
        response = self.client.post(self.login_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('token', response.data)
        self.assertEqual(response.data['user']['username'], 'loginuser')

    def test_login_invalid_credentials_fails(self):
        User.objects.create_user(username='loginuser', email='login@example.com', password='mypassword123')
        payload = {
            "username": "loginuser",
            "password": "wrongpassword"
        }
        response = self.client.post(self.login_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_public_register_enforces_buyer_role_single_vendor(self):
        """
        Single-vendor security invariant: public POST /api/register/ always assigns role='buyer'
        even if a client attempts to pass role='seller' or 'admin'.
        """
        payload = {
            "username": "public_shopper",
            "email": "shopper@example.com",
            "password": "buyerpassword123",
            "password_confirm": "buyerpassword123",
            "role": "seller"
        }
        response = self.client.post(self.register_url, payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['user']['role'], 'buyer')
        user = User.objects.get(username="public_shopper")
        self.assertTrue(hasattr(user, 'profile'))
        self.assertEqual(user.profile.role, 'buyer')
        self.assertFalse(user.is_staff)

    def test_profile_returns_authoritative_role(self):
        """
        GET /api/user/ returns database-backed authoritative role.
        """
        user = User.objects.create_user(username='verified_buyer', email='vb@example.com', password='password123')
        token = Token.objects.create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        response = self.client.get('/api/user/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['role'], 'buyer')

    def test_expired_token_rejected_and_min_password_enforced(self):
        """
        Expired DRF tokens must be rejected with 401 and deleted; short passwords (<8) rejected.
        """
        from datetime import timedelta
        from django.utils import timezone

        short_pw = self.client.post(self.register_url, {
            "username": "shortpwuser",
            "email": "short@example.com",
            "password": "123456",
            "password_confirm": "123456",
        }, format='json')
        self.assertEqual(short_pw.status_code, status.HTTP_400_BAD_REQUEST)

        user = User.objects.create_user(username='exp_user', email='exp@example.com', password='password123')
        token = Token.objects.create(user=user)
        Token.objects.filter(pk=token.pk).update(created=timezone.now() - timedelta(days=10))

        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        res = self.client.get('/api/user/')
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(Token.objects.filter(pk=token.pk).exists())
