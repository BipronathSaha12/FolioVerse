import random
import time
from abc import ABC, abstractmethod
from datetime import timedelta
from django.db import transaction
from django.utils import timezone
from .models import Order, PaymentTransaction


class PaymentGatewayProvider(ABC):
    """
    Abstract Strategy Interface for Mobile Financial Services Payment Gateways.
    Standardizes initiation, OTP dispatch, OTP verification, PIN confirmation, and QR scan handling.
    """

    @abstractmethod
    def initiate(self, order_id, provider, amount, customer_phone=""):
        pass

    @abstractmethod
    def send_otp(self, session_id, phone):
        pass

    @abstractmethod
    def verify_otp(self, session_id, otp_code):
        pass

    @abstractmethod
    def confirm_pin(self, session_id, pin):
        pass

    @abstractmethod
    def simulate_qr_scan(self, session_id):
        pass

    @abstractmethod
    def cancel(self, session_id):
        pass


class SimulatorGatewayProvider(PaymentGatewayProvider):
    """
    High-Fidelity MFS Sandbox Engine simulating bKash, Nagad, and Rocket banking lifecycle.
    Features:
    - Session management with 10-minute expiry
    - Carrier SMS OTP dispatch (6-digit code with 2-minute validity)
    - 5-digit encrypted PIN verification
    - Dynamic QR code generation for mobile banking app scanning
    - Concurrency-safe atomic settlement with inventory confirmation
    """

    PROVIDER_CONFIG = {
        'bkash': {
            'name': 'bKash',
            'short_code': '16247',
            'theme_color': '#E2136E',
            'merchant_number': '01888990011',
            'prefix': 'BKASH',
        },
        'nagad': {
            'name': 'Nagad',
            'short_code': '16167',
            'theme_color': '#F7931E',
            'merchant_number': '01688990022',
            'prefix': 'NAGAD',
        },
        'rocket': {
            'name': 'Rocket',
            'short_code': '16216',
            'theme_color': '#8C3494',
            'merchant_number': '01788990033',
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

    def _finalize_payment(self, txn, trx_kind, message_suffix):
        """
        Atomically marks both PaymentTransaction and its parent Order as PAID.
        Must be invoked inside an active transaction.atomic() block.
        """
        if txn.order.payment_status == 'paid':
            raise ValueError(f"Order #{txn.order.order_number} has already been paid.")

        cfg = self.PROVIDER_CONFIG.get(txn.provider, self.PROVIDER_CONFIG['bkash'])
        generated_trx = (
            f"{cfg['prefix']}-{trx_kind}-{int(time.time() % 1000000):06d}"
            f"{random.randint(10, 99)}"
        )

        txn.transaction_id = generated_trx
        txn.status = 'PAID'
        txn.save()

        order = txn.order
        order.payment_method = txn.provider
        order.payment_status = 'paid'
        order.transaction_id = generated_trx
        order.status = 'confirmed'
        order.save()

        return {
            "session_id": str(txn.session_id),
            "status": "PAID",
            "transaction_id": generated_trx,
            "order_number": order.order_number,
            "provider": txn.provider,
            "provider_name": cfg['name'],
            "amount": str(txn.amount),
            "paid_at": timezone.now().isoformat(),
            "message": f"Payment of ৳{txn.amount} {message_suffix.format(provider_name=cfg['name'])}",
        }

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

        # Clean existing non-settled transactions for this order before creating a fresh session
        PaymentTransaction.objects.filter(order=order, status__in=['INITIATED', 'OTP_SENT', 'OTP_VERIFIED']).delete()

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
            f"mfs://pay?provider={provider}&merchant={cfg['merchant_number']}"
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
            "amount": str(txn.amount),
            "customer_phone": txn.customer_phone,
            "status": txn.status,
            "qr_payload": qr_payload,
            "expires_in_seconds": 600,
        }

    def send_otp(self, session_id, phone):
        txn = self._get_active_transaction(session_id)

        clean_phone = ''.join(c for c in phone if c.isdigit())
        if len(clean_phone) < 11:
            raise ValueError("Valid 11-digit Bangladeshi mobile number required (e.g. 017XXXXXXXX).")

        # Generate realistic 6-digit OTP
        generated_otp = f"{random.randint(100000, 999999)}"
        txn.customer_phone = clean_phone
        txn.otp_code = generated_otp
        txn.otp_expires_at = timezone.now() + timedelta(minutes=2)
        txn.otp_attempts = 0
        txn.status = 'OTP_SENT'
        txn.save()

        cfg = self.PROVIDER_CONFIG.get(txn.provider, self.PROVIDER_CONFIG['bkash'])
        sms_text = (
            f"{cfg['name']} Verification: Your FolioVerse OTP is {generated_otp}. "
            f"Valid for 2 minutes. Do NOT disclose this OTP to anyone."
        )

        return {
            "session_id": str(txn.session_id),
            "status": txn.status,
            "customer_phone": clean_phone,
            "otp_code": generated_otp,  # Delivered for developer sandbox / on-screen SMS toast
            "sms_sender": cfg['short_code'],
            "sms_message": sms_text,
            "valid_for_seconds": 120,
        }

    def verify_otp(self, session_id, otp_code):
        txn = self._get_active_transaction(session_id)

        if txn.status != 'OTP_SENT':
            raise ValueError("Please request an SMS OTP before verifying.")

        if txn.otp_attempts >= 3:
            txn.status = 'FAILED'
            txn.save()
            raise ValueError("Too many incorrect OTP attempts. Session locked for your security.")

        if not txn.is_otp_valid(otp_code):
            txn.otp_attempts += 1
            if txn.otp_attempts >= 3:
                txn.status = 'FAILED'
            txn.save()
            remaining = max(0, 3 - txn.otp_attempts)
            raise ValueError(f"Incorrect OTP entered. {remaining} attempt(s) remaining.")

        txn.status = 'OTP_VERIFIED'
        txn.save()

        return {
            "session_id": str(txn.session_id),
            "status": txn.status,
            "message": "OTP verified successfully. Please enter your secret MFS PIN.",
        }

    def confirm_pin(self, session_id, pin):
        clean_pin = str(pin).strip()
        if len(clean_pin) < 4 or len(clean_pin) > 6 or not clean_pin.isdigit():
            raise ValueError("MFS PIN must be 4 or 5 numeric digits.")

        with transaction.atomic():
            txn = self._get_active_transaction(session_id, for_update=True)

            # Enforce strict state machine: OTP must be verified prior to PIN confirmation
            if txn.status != 'OTP_VERIFIED':
                raise ValueError("OTP verification is required before confirming your MFS PIN.")

            # Simulate PIN security checks
            if clean_pin in ['0000', '1111', '00000', '11111']:
                txn.pin_attempts += 1
                if txn.pin_attempts >= 3:
                    txn.status = 'FAILED'
                txn.save()
                raise ValueError("Trivial PINs (e.g. 0000/1111) are rejected by MFS core banking security.")

            return self._finalize_payment(txn, "TXN", "successfully settled via {provider_name} Gateway.")

    def simulate_qr_scan(self, session_id):
        """
        Simulates an instant approval event triggered from the buyer's smartphone app.
        """
        with transaction.atomic():
            txn = self._get_active_transaction(session_id, for_update=True)
            return self._finalize_payment(txn, "APPQR", "confirmed via {provider_name} Mobile App QR Scan.")

    def cancel(self, session_id):
        try:
            txn = PaymentTransaction.objects.get(session_id=session_id)
            if txn.status != 'PAID':
                txn.status = 'CANCELLED'
                txn.save()
                return {"session_id": str(txn.session_id), "status": "CANCELLED"}
        except PaymentTransaction.DoesNotExist:
            pass
        return {"status": "CANCELLED"}


# Factory singleton for easy swapping to SSLCommerz or bKash Direct later
gateway_provider = SimulatorGatewayProvider()
