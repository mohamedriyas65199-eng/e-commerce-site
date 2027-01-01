from django.contrib.auth.models import User
from rest_framework import serializers
from .models import Order, OrderItem, Product


def user_payload(user):
    return {
        "id": user.id, "username": user.username, "email": user.email,
        "first_name": user.first_name,
        "role": "admin" if (user.is_staff or user.is_superuser) else "user",
        "is_admin": bool(user.is_staff or user.is_superuser),
    }


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ["username", "email", "first_name", "password"]

    def create(self, validated):
        return User.objects.create_user(**validated)


class ProductSerializer(serializers.ModelSerializer):
    in_stock = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = ["id", "name", "slug", "description", "price", "compare_price",
                  "category", "stock", "colour", "rating", "is_active", "in_stock"]

    def get_in_stock(self, obj):
        return obj.stock > 0


class OrderItemSerializer(serializers.ModelSerializer):
    line_total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = OrderItem
        fields = ["id", "product", "product_name", "unit_price", "quantity", "line_total"]


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)
    user_email = serializers.CharField(source="user.email", read_only=True)

    class Meta:
        model = Order
        fields = ["id", "username", "user_email", "status", "customer_name", "phone",
                  "address", "city", "pincode", "payment_method", "payment_status",
                  "transaction_id", "subtotal", "shipping", "total", "items",
                  "created_at", "updated_at"]


class CheckoutItemSerializer(serializers.Serializer):
    product_id = serializers.IntegerField()
    quantity = serializers.IntegerField(min_value=1, max_value=50)


class CheckoutSerializer(serializers.Serializer):
    customer_name = serializers.CharField(max_length=120)
    phone = serializers.CharField(max_length=20)
    address = serializers.CharField()
    city = serializers.CharField(max_length=80)
    pincode = serializers.CharField(max_length=10)
    payment_method = serializers.ChoiceField(choices=Order.PaymentMethod.choices, default="cod")
    items = CheckoutItemSerializer(many=True)

    def validate_items(self, value):
        if not value:
            raise serializers.ValidationError("Cart is empty.")
        return value

    def validate_pincode(self, value):
        if not value.strip().isdigit() or len(value.strip()) != 6:
            raise serializers.ValidationError("Enter a 6-digit pincode.")
        return value.strip()

    def validate_phone(self, value):
        digits = "".join(c for c in value if c.isdigit())
        if len(digits) < 10:
            raise serializers.ValidationError("Enter a valid phone number.")
        return value
