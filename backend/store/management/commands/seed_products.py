from django.core.management.base import BaseCommand
from store.models import Product

# Original demo products for "Northlane", a fictional demo store.
PRODUCTS = [
    ("Canvas Day Backpack", "Bags", "1299", "1899", 40, "#8A5A2B", "4.6",
     "Water-resistant canvas backpack with a padded 15-inch laptop sleeve and two bottle pockets."),
    ("Leather Weekender Bag", "Bags", "3499", "4999", 18, "#5B3A29", "4.8",
     "Full-grain look weekender with brass zips, shoe pocket and detachable shoulder strap."),
    ("Minimal Steel Watch", "Watches", "2499", "3999", 25, "#222222", "4.7",
     "Brushed steel case, plain dial, Japanese movement and a genuine leather strap."),
    ("Sport Chrono Watch", "Watches", "1999", "2999", 30, "#1F4D3A", "4.5",
     "Lightweight sports watch with stopwatch dials and 5ATM water resistance."),
    ("Runner Flex Shoes", "Shoes", "1799", "2599", 50, "#B83F02", "4.6",
     "Breathable knit running shoes with soft foam sole, made for daily 5 km runs."),
    ("Classic White Sneakers", "Shoes", "1499", "2199", 45, "#444444", "4.7",
     "Clean white sneakers that go with everything. Cushioned insole, rubber outsole."),
    ("Wireless Noise-Cancel Headphones", "Electronics", "2999", "4999", 35, "#243B53", "4.8",
     "40-hour battery, active noise cancellation and clear call microphones."),
    ("True Wireless Earbuds", "Electronics", "1299", "1999", 60, "#334E68", "4.4",
     "Small earbuds with punchy bass, touch controls and a pocketable charging case."),
    ("Ceramic Dinner Set (16 pc)", "Home", "1899", "2799", 20, "#7A4A00", "4.6",
     "Matte ceramic plates and bowls for four. Microwave and dishwasher safe."),
    ("Cotton Bedsheet Set", "Home", "999", "1499", 55, "#486581", "4.5",
     "Soft cotton double bedsheet with two pillow covers. Colour-fast print."),
    ("Insulated Steel Bottle 1L", "Fitness", "599", "899", 80, "#177245", "4.7",
     "Keeps water cold for 24 hours. Leak-proof cap, fits car cup holders."),
    ("Anti-Skid Yoga Mat", "Fitness", "799", "1199", 48, "#6B3FA0", "4.6",
     "6 mm thick mat with alignment lines and a carry strap included."),
]


class Command(BaseCommand):
    help = "Create/update the demo product catalog (idempotent)."

    def handle(self, *args, **options):
        created = 0
        for name, category, price, compare, stock, colour, rating, desc in PRODUCTS:
            _, was_created = Product.objects.update_or_create(
                name=name,
                defaults={"category": category, "price": price, "compare_price": compare,
                          "colour": colour, "rating": rating, "description": desc,
                          "is_active": True})
            # Only set stock on first creation so real orders are not overwritten.
            if was_created:
                Product.objects.filter(name=name).update(stock=stock)
                created += 1
        self.stdout.write(self.style.SUCCESS(
            f"Catalog ready: {Product.objects.count()} products ({created} new)."))
