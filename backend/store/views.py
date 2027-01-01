import secrets
from decimal import Decimal

from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response

from .models import Order, OrderItem, Product
from .serializers import (CheckoutSerializer, OrderSerializer, ProductSerializer,
                          RegisterSerializer, user_payload)

FREE_SHIPPING_ABOVE = Decimal("999")
SHIPPING_FEE = Decimal("79")


# ---------- Auth ----------
@api_view(["POST"])
@permission_classes([AllowAny])
def register(request):
    ser = RegisterSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    user = ser.save()
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "user": user_payload(user)}, status=201)


@api_view(["POST"])
@permission_classes([AllowAny])
def login(request):
    user = authenticate(username=request.data.get("username", ""),
                        password=request.data.get("password", ""))
    if not user:
        return Response({"detail": "Invalid username or password."}, status=400)
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "user": user_payload(user)})


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout(request):
    Token.objects.filter(user=request.user).delete()
    return Response({"detail": "Logged out."})


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me(request):
    return Response(user_payload(request.user))


# ---------- Public catalog ----------
@api_view(["GET"])
@permission_classes([AllowAny])
def product_list(request):
    qs = Product.objects.filter(is_active=True)
    search = request.query_params.get("search", "").strip()
    category = request.query_params.get("category", "").strip()
    sort = request.query_params.get("sort", "name")
    if search:
        qs = qs.filter(Q(name__icontains=search) | Q(description__icontains=search)
                       | Q(category__icontains=search))
    if category:
        qs = qs.filter(category__iexact=category)
    ordering = {"price_low": "price", "price_high": "-price",
                "name": "name", "rating": "-rating"}.get(sort, "name")
    qs = qs.order_by(ordering)
    categories = sorted(set(Product.objects.filter(is_active=True)
                            .values_list("category", flat=True)))
    return Response({"products": ProductSerializer(qs, many=True).data,
                     "categories": categories})


@api_view(["GET"])
@permission_classes([AllowAny])
def product_detail(request, slug):
    product = get_object_or_404(Product, slug=slug, is_active=True)
    return Response(ProductSerializer(product).data)


# ---------- Checkout & my orders ----------
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def checkout(request):
    ser = CheckoutSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    data = ser.validated_data
    # Merge duplicate product lines
    wanted = {}
    for line in data["items"]:
        wanted[line["product_id"]] = wanted.get(line["product_id"], 0) + line["quantity"]

    with transaction.atomic():
        products = {p.id: p for p in Product.objects.select_for_update()
                    .filter(id__in=wanted.keys(), is_active=True)}
        if len(products) != len(wanted):
            return Response({"detail": "One or more products are unavailable."}, status=400)
        for pid, qty in wanted.items():
            if products[pid].stock < qty:
                return Response(
                    {"detail": f"Only {products[pid].stock} left for {products[pid].name}."},
                    status=400)
        subtotal = sum((products[pid].price * qty for pid, qty in wanted.items()), Decimal("0"))
        shipping = Decimal("0") if subtotal >= FREE_SHIPPING_ABOVE else SHIPPING_FEE
        method = data["payment_method"]
        is_test_pay = method in {"test_upi", "test_card"}
        order = Order.objects.create(
            user=request.user, customer_name=data["customer_name"], phone=data["phone"],
            address=data["address"], city=data["city"], pincode=data["pincode"],
            payment_method=method,
            payment_status="paid_test" if is_test_pay else "pending",
            transaction_id=("TEST-" + secrets.token_hex(5).upper()) if is_test_pay else "",
            subtotal=subtotal, shipping=shipping, total=subtotal + shipping)
        for pid, qty in wanted.items():
            product = products[pid]
            OrderItem.objects.create(order=order, product=product,
                                     product_name=product.name,
                                     unit_price=product.price, quantity=qty)
            product.stock -= qty
            product.save(update_fields=["stock", "updated_at"])
    return Response(OrderSerializer(order).data, status=201)


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def my_orders(request):
    orders = Order.objects.filter(user=request.user).prefetch_related("items")
    return Response(OrderSerializer(orders, many=True).data)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def cancel_order(request, pk):
    with transaction.atomic():
        order = get_object_or_404(Order.objects.select_for_update(), pk=pk, user=request.user)
        if order.status not in {Order.Status.PLACED, Order.Status.CONFIRMED}:
            return Response({"detail": "This order can no longer be cancelled."}, status=400)
        for item in order.items.select_related("product"):
            if item.product:
                item.product.stock += item.quantity
                item.product.save(update_fields=["stock", "updated_at"])
        order.status = Order.Status.CANCELLED
        if order.payment_status == "paid_test":
            order.payment_status = "refunded_test"
        order.save(update_fields=["status", "payment_status", "updated_at"])
    return Response(OrderSerializer(order).data)


# ---------- Admin ----------
@api_view(["GET"])
@permission_classes([IsAdminUser])
def admin_stats(request):
    orders = Order.objects.exclude(status=Order.Status.CANCELLED)
    return Response({
        "products": Product.objects.count(),
        "active_products": Product.objects.filter(is_active=True).count(),
        "orders": Order.objects.count(),
        "revenue": str(orders.aggregate(s=Sum("total"))["s"] or Decimal("0")),
        "customers": User.objects.filter(is_staff=False, is_superuser=False).count(),
        "low_stock": Product.objects.filter(is_active=True, stock__lte=5).count(),
        "orders_by_status": {row["status"]: row["n"] for row in
                             Order.objects.values("status").annotate(n=Count("id"))},
    })


@api_view(["GET", "POST"])
@permission_classes([IsAdminUser])
def admin_products(request):
    if request.method == "POST":
        ser = ProductSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data, status=201)
    return Response(ProductSerializer(Product.objects.all(), many=True).data)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([IsAdminUser])
def admin_product_detail(request, pk):
    product = get_object_or_404(Product, pk=pk)
    if request.method == "DELETE":
        product.delete()
        return Response(status=204)
    if request.method == "PATCH":
        ser = ProductSerializer(product, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)
    return Response(ProductSerializer(product).data)


@api_view(["GET"])
@permission_classes([IsAdminUser])
def admin_orders(request):
    orders = Order.objects.all().prefetch_related("items").select_related("user")
    status_filter = request.query_params.get("status", "").strip()
    if status_filter:
        orders = orders.filter(status=status_filter)
    return Response(OrderSerializer(orders, many=True).data)


@api_view(["PATCH"])
@permission_classes([IsAdminUser])
def admin_order_status(request, pk):
    order = get_object_or_404(Order, pk=pk)
    new_status = request.data.get("status", "")
    if new_status not in Order.Status.values:
        return Response({"detail": "Invalid status."}, status=400)
    with transaction.atomic():
        order = Order.objects.select_for_update().get(pk=pk)
        # Cancelling from admin also restores stock, once.
        if new_status == Order.Status.CANCELLED and order.status != Order.Status.CANCELLED:
            for item in order.items.select_related("product"):
                if item.product:
                    item.product.stock += item.quantity
                    item.product.save(update_fields=["stock", "updated_at"])
            if order.payment_status == "paid_test":
                order.payment_status = "refunded_test"
        order.status = new_status
        order.save(update_fields=["status", "payment_status", "updated_at"])
    return Response(OrderSerializer(order).data)


@api_view(["GET"])
@permission_classes([IsAdminUser])
def admin_customers(request):
    users = (User.objects.filter(is_staff=False, is_superuser=False)
             .annotate(order_count=Count("orders"))
             .order_by("-date_joined"))
    return Response([{
        "id": u.id, "username": u.username, "email": u.email,
        "first_name": u.first_name, "date_joined": u.date_joined,
        "order_count": u.order_count,
    } for u in users])
