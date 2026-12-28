import re
import time
from abc import ABC, abstractmethod
from datetime import timedelta
from django.db import transaction
from django.utils import timezone
from .models import Book, Order, PaymentTransaction
from .redis_inventory import RedisInventoryManager


class PaymentGatewayProvider(ABC):
    """
    Abstract Strategy Interface for Mobile Financial Services Payment Gateways.
    Standardizes initiation, manual Send Money proof submission, and cancellation.
    """

    @abstractmethod
    def initiate(self, order_id, provider, amount=None, customer_phone=""):
        pass

    @abstractmethod
    def submit_manual_payment(self, session_id, sender_number, transaction_id):
        pass

    @abstractmethod
    def cancel(self, session_id):
        pass


class SimulatorGatewayProvider(PaymentGatewayProvider):
    """
    Manual Send Money MFS Gateway Engine for bKash, Nagad, and Rocket.
    Features:
    - Authoritative merchant Send Money number (01305491964) across bKash, Nagad & Rocket
    - Session management with 10-minute expiry enforcing database order.total_amount
    - Strict validation of buyer sender mobile number and unique Transaction ID (TrxID)
    - Keeps orders in 'pending' payment_status until Store Admin verifies & approves
    - Restores reserved PostgreSQL & Redis inventory automatically on session cancellation
    """

    MERCHANT_NUMBER = '01305491964'

    PROVIDER_CONFIG = {
        'bkash': {
            'name': 'bKash',
            'short_code': '16247',
            'theme_color': '#E2136E',
            'merchant_number': '01305491964',
            'account_type': 'Personal (Send Money)',
            'prefix': 'BKASH',
        },
        'nagad': {
            'name': 'Nagad',
            'short_code': '16167',
            'theme_color': '#F7931E',
            'merchant_number': '01305491964',
            'account_type': 'Personal (Send Money)',
            'prefix': 'NAGAD',
        },
        'rocket': {
            'name': 'Rocket',
            'short_code': '16216',
            'theme_color': '#8C3494',
            'merchant_number': '01305491964',
            'account_type': 'Personal (Send Money)',
            'prefix': 'ROCKET',
        },
    }

    TERMINAL_STATUSES = {'PAID', 'CANCELLED', 'FAILED', 'EXPIRED'}

    def _get_active_transaction(self, session_id, for_update=False):
        """
        Fetches a PaymentTransaction and validates that it has not expired or reached a terminal state.
        """
        qs = PaymentTransaction.objects.select_related('order')
        if for_update:
            qs = qs.select_for_update()

        try:
            txn = qs.get(session_id=session_id)
        except PaymentTransaction.DoesNotExist:
            raise ValueError("Payment session not found or invalid.")

        if txn.status == 'PAID':
            raise ValueError("This payment session has already been settled.")
        if txn.status == 'CANCELLED':
            raise ValueError("Payment session was cancelled. Please initiate a new payment.")
        if txn.status == 'FAILED':
            raise ValueError("Payment session is locked due to failed verification attempts. Please initiate a new payment.")
        if txn.status == 'EXPIRED' or txn.is_expired():
            if txn.status != 'EXPIRED':
                txn.status = 'EXPIRED'
                txn.save(update_fields=['status'])
            raise ValueError("Payment session has expired. Please initiate a new payment.")

        return txn

    def _restore_order_inventory_and_cancel(self, order):
        """
        Cancels an unpaid pending order and restores all reserved inventory in PostgreSQL and Redis.
        Must be invoked inside an active transaction.atomic() block.
        """
        locked_order = Order.objects.select_for_update().get(pk=order.pk)
        if locked_order.status == 'cancelled' or locked_order.payment_status == 'paid':
            return False

        for item in locked_order.items.select_related('book').all():
            if item.book_id:
                book = Book.objects.select_for_update().get(pk=item.book_id)
                book.stock += item.quantity
                book.save()
                RedisInventoryManager.warm_stock(book.id, book.stock)

        locked_order.status = 'cancelled'
        locked_order.payment_status = 'failed'
        locked_order.save(update_fields=['status', 'payment_status', 'updated_at'])
        return True

    def initiate(self, order_id, provider, amount=None, customer_phone=""):
        provider = provider.lower()
        if provider not in self.PROVIDER_CONFIG:
            raise ValueError(f"Unsupported MFS provider '{provider}'. Must be bkash, nagad, or rocket.")

        try:
            order = Order.objects.get(pk=order_id)
        except Order.DoesNotExist:
            raise ValueError(f"Order #{order_id} does not exist.")

        if order.payment_status == 'paid':
            raise ValueError(f"Order #{order.order_number} is already paid.")
        if order.status == 'cancelled':
            raise ValueError(f"Order #{order.order_number} has been cancelled.")
        if order.total_amount <= 0:
            raise ValueError("Order total amount must be greater than zero.")

        # Reject re-initiation if payment proof is already pending admin verification
        if PaymentTransaction.objects.filter(order=order, status='PENDING_VERIFICATION').exists():
            raise ValueError(
                f"Payment proof for Order #{order.order_number} has already been submitted and is awaiting verification."
            )

        # Clean existing unsubmitted sessions for this order before issuing a new session
        PaymentTransaction.objects.filter(
            order=order,
            status__in=['INITIATED', 'OTP_SENT', 'OTP_VERIFIED'],
        ).delete()

        # Always enforce authoritative database order.total_amount (never trust client-supplied amount)
        txn = PaymentTransaction.objects.create(
            order=order,
            provider=provider,
            amount=order.total_amount,
            customer_phone=customer_phone or order.customer_phone,
            status='INITIATED',
        )

        cfg = self.PROVIDER_CONFIG[provider]
        qr_payload = (
            f"mfs://send?provider={provider}&recipient={cfg['merchant_number']}"
            f"&amount={txn.amount}&order={order.order_number}&session={txn.session_id}"
        )

        return {
            "session_id": str(txn.session_id),
            "order_number": order.order_number,
            "order_id": order.id,
            "provider": provider,
            "provider_name": cfg['name'],
            "theme_color": cfg['theme_color'],
            "short_code": cfg['short_code'],
            "merchant_number": cfg['merchant_number'],
            "account_type": cfg['account_type'],
            "amount": str(txn.amount),
            "customer_phone": txn.customer_phone,
            "status": txn.status,
            "qr_payload": qr_payload,
            "expires_in_seconds": 600,
        }

    def submit_manual_payment(self, session_id, sender_number, transaction_id):
        """
        Records buyer's manual Send Money proof (sender mobile number + MFS TrxID).
        Keeps Order.payment_status='pending' so Store Admin verifies and approves it.
        """
        clean_phone = ''.join(c for c in str(sender_number or '') if c.isdigit())
        if len(clean_phone) < 11:
            raise ValueError("Please enter your valid 11-digit sender mobile number (e.g. 017XXXXXXXX).")

        clean_trx = str(transaction_id or '').strip().upper()
        if len(clean_trx) < 6 or len(clean_trx) > 64 or not re.match(r'^[A-Z0-9\-_]+$', clean_trx):
            raise ValueError("Please enter a valid Transaction ID (at least 6 alphanumeric characters from your SMS/app).")

        with transaction.atomic():
            txn = self._get_active_transaction(session_id, for_update=True)
            if txn.order.payment_status == 'paid':
                raise ValueError(f"Order #{txn.order.order_number} has already been paid.")
            if txn.order.status == 'cancelled':
                raise ValueError(f"Order #{txn.order.order_number} has been cancelled.")

            # Prevent reuse of the same Transaction ID across different orders
            duplicate_exists = (
                Order.objects.filter(transaction_id__iexact=clean_trx)
                .exclude(pk=txn.order_id)
                .exclude(status='cancelled')
                .exists()
            )
            if duplicate_exists:
                raise ValueError(f"Transaction ID '{clean_trx}' has already been used for another order.")

            cfg = self.PROVIDER_CONFIG.get(txn.provider, self.PROVIDER_CONFIG['bkash'])

            txn.customer_phone = clean_phone
            txn.transaction_id = clean_trx
            txn.status = 'PENDING_VERIFICATION'
            txn.save()

            order = txn.order
            order.payment_method = txn.provider
            order.payment_status = 'pending'  # Awaits Admin verification & approval
            order.transaction_id = clean_trx
            order.customer_phone = clean_phone
            order.status = 'confirmed'
            order.save()

        return {
            "session_id": str(txn.session_id),
            "status": "PENDING_VERIFICATION",
            "payment_status": "pending",
            "transaction_id": clean_trx,
            "sender_number": clean_phone,
            "merchant_number": cfg['merchant_number'],
            "order_number": order.order_number,
            "provider": txn.provider,
            "provider_name": cfg['name'],
            "amount": str(txn.amount),
            "submitted_at": timezone.now().isoformat(),
            "message": (
                f"{cfg['name']} payment proof (TrxID: {clean_trx}) submitted to Store Admin "
                f"for verification against {cfg['merchant_number']}."
            ),
        }

    def send_otp(self, session_id, phone):
        raise ValueError(
            f"Simulated OTP is disabled. Please Send Money to {self.MERCHANT_NUMBER} and submit your Transaction ID."
        )

    def verify_otp(self, session_id, otp_code):
        raise ValueError(
            f"Simulated OTP is disabled. Please Send Money to {self.MERCHANT_NUMBER} and submit your Transaction ID."
        )

    def confirm_pin(self, session_id, pin):
        raise ValueError(
            f"Simulated PIN settlement is disabled. Please Send Money to {self.MERCHANT_NUMBER} and submit your Transaction ID for Admin approval."
        )

    def simulate_qr_scan(self, session_id):
        raise ValueError(
            f"Simulated QR auto-settlement is disabled. Please Send Money to {self.MERCHANT_NUMBER} and submit your Transaction ID for Admin approval."
        )

    def cancel(self, session_id):
        with transaction.atomic():
            try:
                txn = PaymentTransaction.objects.select_related('order').select_for_update().get(session_id=session_id)
            except PaymentTransaction.DoesNotExist:
                return {"status": "CANCELLED", "restored_stock": False}

            restored = False
            if txn.status not in ('PAID', 'PENDING_VERIFICATION'):
                txn.status = 'CANCELLED'
                txn.save(update_fields=['status'])
                if txn.order and not txn.order.transaction_id:
                    restored = self._restore_order_inventory_and_cancel(txn.order)
            return {
                "session_id": str(txn.session_id),
                "status": txn.status,
                "order_id": txn.order_id,
                "restored_stock": restored,
            }


# Factory singleton for easy swapping to automated PGW webhooks later
gateway_provider = SimulatorGatewayProvider()
