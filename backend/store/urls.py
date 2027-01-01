from django.urls import path
from . import views

urlpatterns = [
    path("auth/register/", views.register),
    path("auth/login/", views.login),
    path("auth/logout/", views.logout),
    path("auth/me/", views.me),
    path("products/", views.product_list),
    path("products/<slug:slug>/", views.product_detail),
    path("orders/checkout/", views.checkout),
    path("orders/", views.my_orders),
    path("orders/<int:pk>/cancel/", views.cancel_order),
    path("admin/stats/", views.admin_stats),
    path("admin/products/", views.admin_products),
    path("admin/products/<int:pk>/", views.admin_product_detail),
    path("admin/orders/", views.admin_orders),
    path("admin/orders/<int:pk>/status/", views.admin_order_status),
    path("admin/customers/", views.admin_customers),
]
