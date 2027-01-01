import os

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = ("Create/update the store admin from ADMIN_USERNAME / ADMIN_EMAIL / "
            "ADMIN_PASSWORD environment variables. Does nothing if they are not set. "
            "Never hardcode a password in code.")

    def handle(self, *args, **options):
        username = os.getenv("ADMIN_USERNAME", "").strip()
        password = os.getenv("ADMIN_PASSWORD", "")
        email = os.getenv("ADMIN_EMAIL", "").strip()
        if not username or not password:
            self.stdout.write("ADMIN_USERNAME/ADMIN_PASSWORD not set - skipping admin seed.")
            return
        user, created = User.objects.get_or_create(
            username=username, defaults={"email": email})
        user.email = email or user.email
        user.is_staff = True
        user.is_superuser = True
        user.set_password(password)
        user.save()
        self.stdout.write(self.style.SUCCESS(
            f"Admin '{username}' {'created' if created else 'updated'}."))
