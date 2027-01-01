from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management import call_command
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from .models import Order, Product


def auth(client, user):
    token, _ = Token.objects.get_or_create(user=user)
    client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")


CHECKOUT = {"customer_name": "Test User", "phone": "9876543210",
            "address": "1 Main Street", "city": "Perambalur", "pincode": "621212"}


class StoreApiTests(APITestCase):
    def setUp(self):
        call_command("seed_products", verbosity=0)
        self.user = User.objects.create_user("mohamed", password="testpass123",
                                             email="m@example.com")
        self.other = User.objects.create_user("other", password="testpass123")
        self.admin = User.objects.create_user("admin", password="adminpass123",
                                              is_staff=True, is_superuser=True)
        self.backpack = Product.objects.get(name="Canvas Day Backpack")   # 1299, stock 40
        self.bottle = Product.objects.get(name="Insulated Steel Bottle 1L")  # 599, stock 80

    # Catalog
    def test_catalog_public_and_seeded(self):
        res = self.client.get("/api/products/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.data["products"]), 12)
        self.assertIn("Bags", res.data["categories"])

    def test_search_filter_sort_detail(self):
        res = self.client.get("/api/products/?search=backpack")
        self.assertEqual(len(res.data["products"]), 1)
        res = self.client.get("/api/products/?category=Shoes&sort=price_low")
        prices = [Decimal(p["price"]) for p in res.data["products"]]
        self.assertEqual(prices, sorted(prices))
        res = self.client.get(f"/api/products/{self.backpack.slug}/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["name"], "Canvas Day Backpack")

    # Auth & roles
    def test_register_login_me_role_logout(self):
        res = self.client.post("/api/auth/register/",
                               {"username": "newuser", "password": "newpass123",
                                "email": "n@example.com"}, format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["user"]["role"], "user")
        res = self.client.post("/api/auth/login/",
                               {"username": "admin", "password": "adminpass123"}, format="json")
        self.assertEqual(res.data["user"]["role"], "admin")
        auth(self.client, self.user)
        self.assertEqual(self.client.get("/api/auth/me/").data["role"], "user")
        self.assertEqual(self.client.post("/api/auth/logout/").status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)

    def test_unauthenticated_blocked(self):
        self.assertEqual(self.client.get("/api/orders/").status_code, 401)
        self.assertEqual(self.client.post("/api/orders/checkout/", {}, format="json").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/stats/").status_code, 401)

    def test_normal_user_forbidden_from_admin(self):
        auth(self.client, self.user)
        for url in ["/api/admin/stats/", "/api/admin/products/",
                    "/api/admin/orders/", "/api/admin/customers/"]:
            self.assertEqual(self.client.get(url).status_code, 403, url)

    # Checkout
    def test_checkout_creates_order_decrements_stock_totals(self):
        auth(self.client, self.user)
        res = self.client.post("/api/orders/checkout/",
                               {**CHECKOUT, "payment_method": "test_upi",
                                "items": [{"product_id": self.backpack.id, "quantity": 1},
                                          {"product_id": self.bottle.id, "quantity": 1}]},
                               format="json")
        self.assertEqual(res.status_code, 201, res.data)
        # 1299 + 599 = 1898 >= 999 so free shipping
        self.assertEqual(Decimal(res.data["subtotal"]), Decimal("1898.00"))
        self.assertEqual(Decimal(res.data["shipping"]), Decimal("0.00"))
        self.assertEqual(Decimal(res.data["total"]), Decimal("1898.00"))
        self.assertEqual(res.data["payment_status"], "paid_test")
        self.assertTrue(res.data["transaction_id"].startswith("TEST-"))
        self.backpack.refresh_from_db(); self.bottle.refresh_from_db()
        self.assertEqual((self.backpack.stock, self.bottle.stock), (39, 79))

    def test_checkout_shipping_fee_and_cod(self):
        auth(self.client, self.user)
        res = self.client.post("/api/orders/checkout/",
                               {**CHECKOUT, "payment_method": "cod",
                                "items": [{"product_id": self.bottle.id, "quantity": 1}]},
                               format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(Decimal(res.data["shipping"]), Decimal("79.00"))
        self.assertEqual(Decimal(res.data["total"]), Decimal("678.00"))
        self.assertEqual(res.data["payment_status"], "pending")

    def test_insufficient_stock_and_bad_input_rejected(self):
        auth(self.client, self.user)
        res = self.client.post("/api/orders/checkout/",
                               {**CHECKOUT, "items": [{"product_id": self.bottle.id,
                                                       "quantity": 999}]}, format="json")
        self.assertEqual(res.status_code, 400)
        self.bottle.refresh_from_db()
        self.assertEqual(self.bottle.stock, 80)
        res = self.client.post("/api/orders/checkout/",
                               {**CHECKOUT, "pincode": "123",
                                "items": [{"product_id": self.bottle.id, "quantity": 1}]},
                               format="json")
        self.assertEqual(res.status_code, 400)

    # Orders isolation, cancel, admin flow
    def _place_order(self, user):
        auth(self.client, user)
        res = self.client.post("/api/orders/checkout/",
                               {**CHECKOUT, "items": [{"product_id": self.backpack.id,
                                                       "quantity": 2}]}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        return res.data["id"]

    def test_user_isolation_and_cancel_restores_stock(self):
        order_id = self._place_order(self.user)
        self.backpack.refresh_from_db()
        self.assertEqual(self.backpack.stock, 38)
        auth(self.client, self.other)
        self.assertEqual(self.client.get("/api/orders/").data, [])
        self.assertEqual(self.client.post(f"/api/orders/{order_id}/cancel/").status_code, 404)
        auth(self.client, self.user)
        res = self.client.post(f"/api/orders/{order_id}/cancel/")
        self.assertEqual(res.data["status"], "cancelled")
        self.backpack.refresh_from_db()
        self.assertEqual(self.backpack.stock, 40)
        # Cannot cancel twice
        self.assertEqual(self.client.post(f"/api/orders/{order_id}/cancel/").status_code, 400)

    def test_admin_product_crud(self):
        auth(self.client, self.admin)
        res = self.client.post("/api/admin/products/",
                               {"name": "Test Wallet", "price": "499", "category": "Bags",
                                "stock": 10, "description": "Slim wallet"}, format="json")
        self.assertEqual(res.status_code, 201, res.data)
        pid = res.data["id"]
        res = self.client.patch(f"/api/admin/products/{pid}/", {"price": "449"}, format="json")
        self.assertEqual(Decimal(res.data["price"]), Decimal("449.00"))
        self.assertEqual(self.client.delete(f"/api/admin/products/{pid}/").status_code, 204)
        self.assertFalse(Product.objects.filter(id=pid).exists())

    def test_admin_orders_customers_stats_status(self):
        order_id = self._place_order(self.user)
        auth(self.client, self.admin)
        stats = self.client.get("/api/admin/stats/").data
        self.assertEqual(stats["products"], 12)
        self.assertEqual(stats["orders"], 1)
        self.assertEqual(stats["customers"], 2)
        self.assertEqual(Decimal(stats["revenue"]), Decimal("2598.00"))
        orders = self.client.get("/api/admin/orders/").data
        self.assertEqual(orders[0]["username"], "mohamed")
        self.assertEqual(orders[0]["items"][0]["product_name"], "Canvas Day Backpack")
        customers = self.client.get("/api/admin/customers/").data
        self.assertEqual({c["username"] for c in customers}, {"mohamed", "other"})
        self.assertNotIn("password", customers[0])
        res = self.client.patch(f"/api/admin/orders/{order_id}/status/",
                                {"status": "shipped"}, format="json")
        self.assertEqual(res.data["status"], "shipped")
        res = self.client.patch(f"/api/admin/orders/{order_id}/status/",
                                {"status": "bogus"}, format="json")
        self.assertEqual(res.status_code, 400)
        # User sees tracking status on own order
        auth(self.client, self.user)
        self.assertEqual(self.client.get("/api/orders/").data[0]["status"], "shipped")
