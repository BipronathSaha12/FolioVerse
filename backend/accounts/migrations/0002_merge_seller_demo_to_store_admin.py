from django.db import migrations


def merge_seller_demo_into_store_admin(apps, schema_editor):
    """
    Single-vendor transition: unify seller_demo with Store Administrator privileges
    so Seller and Admin perform identical store operations.
    """
    User = apps.get_model('auth', 'User')
    UserProfile = apps.get_model('accounts', 'UserProfile')

    seller_user = User.objects.filter(username='seller_demo').first()
    if seller_user:
        if not seller_user.is_staff:
            seller_user.is_staff = True
            seller_user.save(update_fields=['is_staff'])
        profile, _ = UserProfile.objects.get_or_create(user=seller_user)
        if profile.role != 'admin':
            profile.role = 'admin'
            profile.save(update_fields=['role'])


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(merge_seller_demo_into_store_admin, migrations.RunPython.noop),
    ]
