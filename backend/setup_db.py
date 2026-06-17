import sqlite3
import os
import chromadb
from datetime import date, timedelta
import random

# DATA_DIR: override via env var for Docker volumes; default to the same
# directory as this file so local dev still works without any config.
_HERE    = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get("DATA_DIR", _HERE)
DB_PATH    = os.path.join(DATA_DIR, "ecommerce.db")
CHROMA_PATH = os.path.join(DATA_DIR, "chroma_db")

def setup_sqlite():
    os.makedirs(DATA_DIR, exist_ok=True)
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()

    today = date.today()

    # ── daily_sales ──────────────────────────────────────────────────────────
    cursor.execute('''
        CREATE TABLE daily_sales (
            date TEXT PRIMARY KEY,
            revenue REAL,
            orders INTEGER
        )
    ''')

    random.seed(42)
    sales_data = []
    for i in range(29, 8, -1):          # days 29 → 9: healthy baseline
        d = today - timedelta(days=i)
        rev = round(random.uniform(13500, 16500), 2)
        orders = random.randint(130, 165)
        sales_data.append((d.isoformat(), rev, orders))

    # Days 8–2: gradual decline as headphones go low then out-of-stock
    for i, (rev, orders) in enumerate(
        [(12800, 122), (11500, 110), (10200, 98), (9100, 88),
         (9300, 90),  (8800, 85),  (8000, 75)],
        start=2
    ):
        sales_data.append(((today - timedelta(days=8 - i + 2 - 1 + 2)).isoformat(), rev, orders))

    # Explicitly set the last 2 days for the demo scenario
    sales_data = [r for r in sales_data if r[0] not in {
        (today - timedelta(days=1)).isoformat(), today.isoformat()
    }]
    sales_data.append(((today - timedelta(days=1)).isoformat(), 8000.0, 75))
    sales_data.append((today.isoformat(), 8200.0, 78))

    # Sort and de-duplicate by date
    seen = set()
    deduped = []
    for row in sorted(sales_data, key=lambda r: r[0]):
        if row[0] not in seen:
            seen.add(row[0])
            deduped.append(row)

    cursor.executemany(
        'INSERT INTO daily_sales (date, revenue, orders) VALUES (?, ?, ?)', deduped
    )

    # ── product_sales ─────────────────────────────────────────────────────────
    # Per-product daily breakdown — answers "which product drove the revenue drop?"
    cursor.execute('''
        CREATE TABLE product_sales (
            date TEXT,
            product_id TEXT,
            revenue REAL,
            units_sold INTEGER,
            PRIMARY KEY (date, product_id)
        )
    ''')

    # Unit prices and healthy-day baseline units
    unit_prices  = {'P001': 89.99, 'P002': 249.99, 'P003': 79.99,
                    'P004': 349.99, 'P005': 39.99,  'P006': 49.99}
    base_units   = {'P001': 62,    'P002': 12,      'P003': 28,
                    'P004': 6,     'P005': 20,       'P006': 15}

    rng = random.Random(77)
    product_sales_rows = []

    for i in range(29, -1, -1):
        d = (today - timedelta(days=i)).isoformat()
        for pid, b_units in base_units.items():
            if pid == 'P001':
                if i <= 5:           # OOS — zero sales
                    units = 0
                elif i <= 9:         # Low stock — gradual decline
                    factor = (i - 5) / 4.0
                    units = max(0, round(b_units * factor * rng.uniform(0.85, 1.05)))
                else:
                    units = round(b_units * rng.uniform(0.90, 1.10))
            else:
                units = round(b_units * rng.uniform(0.88, 1.12))
                # Small demand shift to accessories once headphones go OOS
                if i <= 5 and pid in ('P003', 'P005'):
                    units = round(units * 1.08)

            if units > 0:
                rev = round(units * unit_prices[pid] * rng.uniform(0.98, 1.02), 2)
                product_sales_rows.append((d, pid, rev, units))

    cursor.executemany(
        'INSERT INTO product_sales (date, product_id, revenue, units_sold) VALUES (?, ?, ?, ?)',
        product_sales_rows
    )

    # ── inventory ────────────────────────────────────────────────────────────
    cursor.execute('''
        CREATE TABLE inventory (
            product_id TEXT PRIMARY KEY,
            name TEXT,
            stock INTEGER,
            reorder_point INTEGER,
            unit_cost REAL,
            status TEXT
        )
    ''')
    cursor.executemany(
        'INSERT INTO inventory (product_id, name, stock, reorder_point, unit_cost, status) VALUES (?, ?, ?, ?, ?, ?)',
        [
            ('P001', 'Premium Wireless Headphones', 0,  20, 89.99,  'Out of Stock'),  # Root cause
            ('P002', 'Ergonomic Desk Chair',        45, 10, 249.99, 'In Stock'),
            ('P003', 'Mechanical Keyboard',         12, 15, 79.99,  'Low Stock'),
            ('P004', '4K Monitor',                  5,  10, 349.99, 'Low Stock'),
            ('P005', 'USB-C Hub',                   3,  10, 39.99,  'Low Stock'),
            ('P006', 'Laptop Stand',                60, 15, 49.99,  'In Stock'),
        ]
    )

    # ── marketing_campaigns ──────────────────────────────────────────────────
    # Added: channel column for "which channel performed worst?" queries
    cursor.execute('''
        CREATE TABLE marketing_campaigns (
            campaign_id TEXT PRIMARY KEY,
            name TEXT,
            status TEXT,
            spend REAL,
            revenue REAL,
            start_date TEXT,
            target_product_id TEXT,
            channel TEXT
        )
    ''')
    cursor.executemany(
        'INSERT INTO marketing_campaigns '
        '(campaign_id, name, status, spend, revenue, start_date, target_product_id, channel) '
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
            ('C001', 'Summer Audio Sale',      'Active', 500.0, 800.0,
             (today - timedelta(days=10)).isoformat(), 'P001', 'Google Ads'),   # OOS product!
            ('C002', 'Office Setup Promo',     'Active', 300.0, 1500.0,
             (today - timedelta(days=14)).isoformat(), 'P002', 'Email'),
            ('C003', 'Retargeting Ads',        'Paused', 150.0, 0.0,
             (today - timedelta(days=20)).isoformat(), None,   'Retargeting'),
            ('C004', 'Back to Work Keyboards', 'Active', 200.0, 320.0,
             (today - timedelta(days=5)).isoformat(),  'P003', 'Google Ads'),   # Low stock
            ('C005', 'Monitor Deals',          'Active', 180.0, 980.0,
             (today - timedelta(days=7)).isoformat(),  'P004', 'Facebook Ads'),
        ]
    )

    # ── support_tickets ──────────────────────────────────────────────────────
    cursor.execute('''
        CREATE TABLE support_tickets (
            ticket_id TEXT PRIMARY KEY,
            text TEXT,
            status TEXT,
            category TEXT,
            priority TEXT,
            date TEXT
        )
    ''')
    yesterday    = today - timedelta(days=1)
    two_days_ago = today - timedelta(days=2)
    cursor.executemany(
        'INSERT INTO support_tickets (ticket_id, text, status, category, priority, date) VALUES (?, ?, ?, ?, ?, ?)',
        [
            ('T001', 'I wanted to buy the Premium Wireless Headphones but they are out of stock! The ad said they were on sale. Very disappointed.', 'Open', 'Product Availability', 'High', yesterday.isoformat()),
            ('T002', 'The headphones sale is a scam if you have zero stock. I clicked the ad and could not buy anything. Wasted my time.', 'Open', 'Complaint', 'High', yesterday.isoformat()),
            ('T003', 'Where is my ergonomic chair? Ordered 5 days ago and no shipping update.', 'Open', 'Shipping', 'Medium', two_days_ago.isoformat()),
            ('T004', 'You people are the worst! Absolute garbage company, f*** you and your products!!', 'Open', 'Abuse', 'Critical', today.isoformat()),
            ('T005', 'Hi, just checking — do you have an ETA for when the headphones will be back in stock? I really want to buy them.', 'Open', 'Product Availability', 'Low', today.isoformat()),
            ('T006', 'I bought a keyboard 2 weeks ago and one key stopped working. Can I get a replacement or refund?', 'Open', 'Returns', 'Medium', two_days_ago.isoformat()),
        ]
    )

    conn.commit()
    conn.close()
    print(f"SQLite DB setup complete at {DB_PATH}")

def setup_chroma():
    os.makedirs(DATA_DIR, exist_ok=True)
    client = chromadb.PersistentClient(path=CHROMA_PATH)

    # ── Store Policies ────────────────────────────────────────────────────────
    try:
        client.delete_collection("store_policies")
    except Exception:
        pass
    policies = client.create_collection("store_policies")

    policies.add(
        documents=[
            "Content Moderation Policy: Profanity, hate speech, threats, or abusive language directed at staff or other users are strictly prohibited. Severity tiers: (1) Mild profanity — warn user, hide message. (2) Targeted abuse/threats — immediate hide, 7-day account suspension, escalate to Trust & Safety team. (3) Legal threats or doxxing — permanent ban, preserve evidence, notify legal.",
            "Refund & Returns Policy: Customers may request a full refund within 30 days of purchase for any reason. Items must be returned in original condition with original packaging. Defective items qualify for full refund or free replacement within 90 days, regardless of return condition. Digital products are non-refundable after download.",
            "Inventory & Restock Policy: Electronics and high-demand items must be restocked when stock falls below their reorder_point. Items out-of-stock for more than 48 hours require an urgent restock PO. Active marketing campaigns promoting an out-of-stock product must be paused within 24 hours of stockout to avoid customer disappointment and wasted ad spend.",
            "Advertising Compliance Policy: All active advertising campaigns must promote products that are currently in stock and available for purchase. Campaign managers are responsible for monitoring campaign-to-inventory alignment daily. Campaigns found to be promoting unavailable products after 24 hours of stockout must be paused and a customer-facing notice must be added to the product page.",
            "Customer Communication Policy: All open support tickets must receive an initial response within 24 hours (High priority) or 48 hours (Medium priority). Customers who raised a complaint due to an operational failure (e.g. advertised OOS product) are entitled to a goodwill gesture (discount code or expedited shipping on next order).",
        ],
        ids=["policy_mod", "policy_refund", "policy_restock", "policy_ads", "policy_comms"],
        metadatas=[
            {"category": "moderation"},
            {"category": "returns"},
            {"category": "inventory"},
            {"category": "advertising"},
            {"category": "customer_service"},
        ]
    )

    # ── Past Incidents ────────────────────────────────────────────────────────
    try:
        client.delete_collection("past_incidents")
    except Exception:
        pass
    incidents = client.create_collection("past_incidents")

    incidents.add(
        documents=[
            """Incident 2024-11-20 — Sales crash during peak campaign: stockout of top-selling 'Gaming Mouse' while Black Friday ad campaign was live.
Timeline: Revenue dropped 47% over 3 days (from $18,000/day to $9,500/day). Campaign was still running and burning $600/day in ad spend with near-zero conversion. Support ticket volume spiked 3x, mostly complaints about advertised-but-unavailable product.
Root cause: Inventory team failed to flag stockout to marketing team. No automated alert existed.
Actions taken: (1) Paused Gaming Mouse campaign within 6 hours of identifying issue. (2) Issued expedited restock PO — supplier delivered in 4 days. (3) Sent apology email with 10% discount to all customers who viewed product page during stockout. (4) Added waiting-list feature to product page.
Outcome: Revenue recovered to pre-incident level within 6 days of restock. Customer goodwill discount generated $4,200 in follow-up sales.
Lessons: Automate campaign-to-inventory link; any stockout of an advertised product should trigger automatic campaign pause alert.""",

            """Incident 2024-06-15 — Shipping delay crisis due to regional weather event.
Timeline: 340 orders in transit delayed by 3–7 days. Support ticket volume spiked 2.5x over 4 days. Social media mentions of delays increased significantly.
Root cause: Carrier hub in affected region shut down for 48h. No proactive customer communication sent.
Actions taken: (1) Identified all affected orders via carrier API. (2) Sent proactive email to all affected customers within 12 hours with honest ETA and 5% promo code for future order. (3) Offered free expedited shipping on next order. (4) Escalated 23 most frustrated customers for personal outreach by CS team.
Outcome: Support ticket volume returned to baseline within 3 days. Customer satisfaction score remained stable. 2 escalated customers requested and received refunds; remaining 21 were satisfied with the promo offer.
Lessons: Proactive communication before customers complain is 3x more effective at preserving satisfaction than reactive responses. Promo codes on future orders have higher redemption rates (67%) than expected.""",

            """Incident 2024-03-08 — Low-stock cascade: 3 products simultaneously went below reorder point, causing $22,000 in estimated lost weekly revenue.
Timeline: Inventory team was understaffed during a supplier transition. Three high-velocity SKUs (Wireless Earbuds, Smart Watch, Phone Stand) simultaneously dropped to critical levels. Two had active campaigns.
Root cause: Manual inventory monitoring process failed during staffing transition. Reorder alerts were not properly configured for new ERP system.
Actions taken: (1) Emergency restock POs placed for all three SKUs within 24h. (2) Two active campaigns paused. (3) Product pages updated with "back soon" messaging and email capture for waitlist. (4) Inventory monitoring process overhauled with automated daily alerts.
Outcome: Restocks arrived in 5–8 days. Waitlist emails generated 180 captures; 140 converted on restock (78% conversion). One campaign was not successfully paused for 36 hours — this wasted $270 in spend.
Lessons: Multiple simultaneous stockouts amplify the impact. Waitlist capture on OOS pages is high-value — implement this proactively on all low-stock products.""",
        ],
        ids=["inc_stockout_campaign", "inc_shipping_delay", "inc_cascade_stockout"],
        metadatas=[
            {"date": "2024-11-20", "type": "stockout_during_campaign", "revenue_impact": "47_percent_drop"},
            {"date": "2024-06-15", "type": "shipping_delay",           "revenue_impact": "low"},
            {"date": "2024-03-08", "type": "multi_sku_stockout",       "revenue_impact": "22000_weekly"},
        ]
    )

    print(f"Chroma DB setup complete at {CHROMA_PATH}")

if __name__ == "__main__":
    setup_sqlite()
    setup_chroma()
