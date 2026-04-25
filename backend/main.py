# =============================================================================
# LeadRadar — Backend API (FastAPI) v2.1 — Security hardened
# =============================================================================

from fastapi import FastAPI, HTTPException, Depends, BackgroundTasks, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from pydantic import BaseModel, EmailStr, field_validator
from supabase import create_client, Client
import anthropic
import httpx
import stripe
import os
import re
import hashlib
import json
import logging
from datetime import datetime, timedelta
from typing import Optional, List
from dotenv import load_dotenv

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("leadradar")

# =============================================================================
# RATE LIMITER
# =============================================================================

limiter = Limiter(key_func=get_remote_address, default_limits=["200/hour"])

# =============================================================================
# APP
# =============================================================================

app = FastAPI(
    title="LeadRadar API",
    version="2.1.0",
    description="AI-powered B2B lead generation from social platforms",
    docs_url=None,       # Disable /docs in production
    redoc_url=None,      # Disable /redoc in production
    openapi_url=None,    # Disable /openapi.json in production
)

# Rate limiter error handler
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Trusted hosts — only accept requests from known domains
ALLOWED_HOSTS = [
    "leadradar-production-f43a.up.railway.app",
    "leadradar-landing.vercel.app",
    "localhost",
    "127.0.0.1",
]
app.add_middleware(TrustedHostMiddleware, allowed_hosts=ALLOWED_HOSTS)

# CORS — whitelist only known origins
ALLOWED_ORIGINS = [
    "https://leadradar-landing.vercel.app",
    "http://localhost:3000",
    "http://localhost:5173",
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST"],   # Only what we need
    allow_headers=["Authorization", "Content-Type"],
)

# =============================================================================
# SECURITY HEADERS MIDDLEWARE
# =============================================================================

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    response.headers["Content-Security-Policy"] = "default-src 'self'"
    # Remove server info
    response.headers.pop("server", None)
    return response


# =============================================================================
# LOGGING MIDDLEWARE
# =============================================================================

@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = datetime.utcnow()
    response = await call_next(request)
    duration = (datetime.utcnow() - start).total_seconds()

    # Log suspicious patterns
    if response.status_code in [401, 403, 429]:
        logger.warning(
            f"SECURITY: {response.status_code} | "
            f"IP: {get_remote_address(request)} | "
            f"Path: {request.url.path} | "
            f"Duration: {duration:.3f}s"
        )
    else:
        logger.info(
            f"{response.status_code} | "
            f"{request.method} {request.url.path} | "
            f"{duration:.3f}s"
        )
    return response


# =============================================================================
# CLIENTS
# =============================================================================

supabase: Client = create_client(
    os.getenv("SUPABASE_URL"),
    os.getenv("SUPABASE_SERVICE_KEY")
)
claude = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_KEY"))
stripe.api_key = os.getenv("STRIPE_SECRET_KEY")

STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET")
PLAN_CREDITS = {"free": 5, "starter": 100, "pro": 500}
STRIPE_PRICE_IDS = {
    "starter": os.getenv("STRIPE_PRICE_STARTER"),
    "pro": os.getenv("STRIPE_PRICE_PRO"),
}

# =============================================================================
# INPUT SANITIZATION
# =============================================================================

BLOCKED_PATTERNS = [
    r"<script", r"javascript:", r"data:", r"\.\./",
    r"union\s+select", r"drop\s+table", r"insert\s+into",
    r"--\s", r";\s*drop", r"exec\s*\(",
]

def sanitize_keyword(keyword: str) -> str:
    """Clean and validate keyword input."""
    if not keyword or not keyword.strip():
        raise HTTPException(400, "Keyword cannot be empty")

    # Strip whitespace and limit length
    keyword = keyword.strip()[:100]

    # Block dangerous patterns
    keyword_lower = keyword.lower()
    for pattern in BLOCKED_PATTERNS:
        if re.search(pattern, keyword_lower):
            logger.warning(f"Blocked suspicious keyword: {keyword}")
            raise HTTPException(400, "Invalid keyword — contains disallowed characters")

    # Only allow safe characters: letters, numbers, spaces, hyphens, dots
    if not re.match(r"^[\w\s\-\.\,\'\"]+$", keyword):
        raise HTTPException(400, "Keyword contains invalid characters")

    return keyword


def sanitize_icp(icp: str) -> str:
    """Clean ICP description input."""
    if not icp:
        return "B2B SaaS product or service"

    icp = icp.strip()[:500]

    for pattern in BLOCKED_PATTERNS:
        if re.search(pattern, icp.lower()):
            raise HTTPException(400, "Invalid ICP description")

    return icp


# =============================================================================
# PYDANTIC MODELS — with validators
# =============================================================================

class ScanRequest(BaseModel):
    keyword: str
    icp_description: Optional[str] = "B2B SaaS product"
    sources: List[str] = ["reddit"]
    user_id: str

    @field_validator("keyword")
    @classmethod
    def validate_keyword(cls, v):
        if len(v.strip()) < 2:
            raise ValueError("Keyword must be at least 2 characters")
        if len(v) > 100:
            raise ValueError("Keyword too long (max 100 characters)")
        return v.strip()

    @field_validator("sources")
    @classmethod
    def validate_sources(cls, v):
        allowed = {"reddit", "hackernews", "twitter", "producthunt"}
        for source in v:
            if source not in allowed:
                raise ValueError(f"Invalid source: {source}")
        return v[:4]  # Max 4 sources

    @field_validator("user_id")
    @classmethod
    def validate_user_id(cls, v):
        # Must be a valid UUID format
        if not re.match(
            r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
            v.lower()
        ):
            raise ValueError("Invalid user_id format")
        return v


class LeadResult(BaseModel):
    post_id: str
    title: str
    url: str
    subreddit: Optional[str]
    score: int
    pain_points: List[str]
    suggested_reply: str
    source: str = "reddit"


class CheckoutRequest(BaseModel):
    plan: str
    user_id: str

    @field_validator("plan")
    @classmethod
    def validate_plan(cls, v):
        if v not in ["starter", "pro"]:
            raise ValueError("Plan must be 'starter' or 'pro'")
        return v


class UserProfile(BaseModel):
    id: str
    email: str
    credits: int
    plan: str
    scans_this_month: int


# =============================================================================
# AUTH MIDDLEWARE
# =============================================================================

async def get_current_user(request: Request) -> dict:
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(401, "Missing or invalid authorization header")

    token = auth_header.replace("Bearer ", "").strip()

    # Basic token format check before hitting Supabase
    if len(token) < 20 or len(token) > 2048:
        raise HTTPException(401, "Invalid token format")

    try:
        user = supabase.auth.get_user(token)
        if not user or not user.user:
            raise HTTPException(401, "Invalid token")
        return {"id": user.user.id, "email": user.user.email}
    except Exception as e:
        logger.error(f"Auth error: {type(e).__name__}")
        raise HTTPException(401, "Authentication failed")


# =============================================================================
# CACHE HELPERS
# =============================================================================

def cache_key(prefix: str, value: str) -> str:
    return f"{prefix}_{hashlib.sha256(value.encode()).hexdigest()[:16]}"


async def get_from_cache(key: str) -> Optional[dict]:
    try:
        row = supabase.table("cache").select("*").eq("key", key).execute()
        if row.data:
            entry = row.data[0]
            if datetime.fromisoformat(entry["expires_at"]) > datetime.utcnow():
                return entry["value"]
            supabase.table("cache").delete().eq("key", key).execute()
    except Exception as e:
        logger.warning(f"Cache read failed: {e}")
    return None


async def set_cache(key: str, value: dict, ttl_hours: int = 6):
    try:
        expires = (datetime.utcnow() + timedelta(hours=ttl_hours)).isoformat()
        supabase.table("cache").upsert(
            {"key": key, "value": value, "expires_at": expires}
        ).execute()
    except Exception as e:
        logger.warning(f"Cache write failed: {e}")


# =============================================================================
# SCRAPERS
# =============================================================================

async def scrape_reddit(keyword: str, limit: int = 25) -> List[dict]:
    key = cache_key("reddit", keyword)
    cached = await get_from_cache(key)
    if cached:
        logger.info(f"Cache HIT: reddit:{keyword[:20]}")
        return cached

    url = f"https://www.reddit.com/search.json?q={keyword}&sort=new&limit={limit}&t=week"
    async with httpx.AsyncClient(
        headers={"User-Agent": "LeadRadar/2.1 (contact@leadradar.io)"},
        timeout=12.0,
        follow_redirects=True
    ) as client:
        try:
            r = await client.get(url)
            r.raise_for_status()
            data = r.json()
        except Exception as e:
            logger.error(f"Reddit scrape error: {e}")
            return []

    posts = [
        {
            "id": p["data"]["id"],
            "title": p["data"]["title"][:300],
            "body": (p["data"].get("selftext", "") or "")[:600],
            "url": f"https://reddit.com{p['data']['permalink']}",
            "subreddit": p["data"]["subreddit"],
            "source": "reddit"
        }
        for p in data["data"]["children"]
        if not p["data"].get("stickied") and p["data"]["title"]
    ]

    if posts:
        await set_cache(key, posts, ttl_hours=6)
    return posts


async def scrape_hackernews(keyword: str) -> List[dict]:
    key = cache_key("hn", keyword)
    cached = await get_from_cache(key)
    if cached:
        return cached

    url = f"https://hn.algolia.com/api/v1/search?query={keyword}&tags=ask_hn,show_hn&numericFilters=created_at_i>{int((datetime.utcnow()-timedelta(days=30)).timestamp())}"
    async with httpx.AsyncClient(timeout=10.0) as client:
        try:
            r = await client.get(url)
            data = r.json()
        except Exception as e:
            logger.error(f"HN scrape error: {e}")
            return []

    posts = [
        {
            "id": f"hn_{hit['objectID']}",
            "title": hit.get("title", "")[:300],
            "body": (hit.get("comment_text") or hit.get("story_text") or "")[:600],
            "url": hit.get("url") or f"https://news.ycombinator.com/item?id={hit['objectID']}",
            "subreddit": "HackerNews",
            "source": "hackernews"
        }
        for hit in data.get("hits", [])[:15]
        if hit.get("title")
    ]

    if posts:
        await set_cache(key, posts, ttl_hours=4)
    return posts


# =============================================================================
# AI SCORING
# =============================================================================

async def score_leads_with_ai(posts: List[dict], icp: str) -> List[dict]:
    if not posts:
        return []

    posts_payload = json.dumps([
        {"id": p["id"], "title": p["title"], "body": p["body"][:400]}
        for p in posts
    ])

    system_prompt = """You are an expert B2B sales analyst. Analyze posts for lead quality.
Return ONLY a valid JSON array, no markdown, no explanation.
Each item: {"post_id": "string", "score": 0-100, "pain_points": ["array","of","strings"], "suggested_reply": "string"}
Only include posts with score >= 60. Pain points: 2-4 short phrases.
Suggested reply: 2-3 sentences, conversational, value-focused, never spammy."""

    try:
        response = claude.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=2000,
            system=system_prompt,
            messages=[{"role": "user", "content": f"ICP: {icp}\n\nPosts:\n{posts_payload}"}]
        )
        raw = response.content[0].text.strip()
        if raw.startswith("```"):
            raw = raw.split("```")[1]
            if raw.startswith("json"):
                raw = raw[4:]
        scored = json.loads(raw.strip())
    except Exception as e:
        logger.error(f"AI scoring error: {e}")
        return []

    post_map = {p["id"]: p for p in posts}
    results = []
    for item in scored:
        if item.get("post_id") in post_map:
            post = post_map[item["post_id"]]
            results.append({
                **post,
                "ai_score": item.get("score", 0),
                "pain_points": item.get("pain_points", [])[:6],
                "suggested_reply": item.get("suggested_reply", "")[:500],
            })

    return sorted(results, key=lambda x: x["ai_score"], reverse=True)


# =============================================================================
# BACKGROUND TASKS
# =============================================================================

def save_leads_and_deduct_credit(user_id: str, keyword: str, leads: List[dict]):
    try:
        supabase.rpc("decrement_credits", {"user_id": user_id}).execute()
        scan = supabase.table("scans").insert({
            "user_id": user_id,
            "keyword": keyword,
            "leads_found": len(leads),
            "credits_used": 1,
        }).execute()
        scan_id = scan.data[0]["id"] if scan.data else None
        for lead in leads:
            supabase.table("leads").insert({
                "user_id": user_id,
                "scan_id": scan_id,
                "post_id": lead["id"],
                "keyword": keyword,
                "source": lead.get("source", "reddit"),
                "title": lead["title"],
                "url": lead["url"],
                "subreddit": lead.get("subreddit"),
                "ai_score": lead["ai_score"],
                "pain_points": lead["pain_points"],
                "suggested_reply": lead["suggested_reply"],
            }).execute()
        logger.info(f"Saved {len(leads)} leads for user {user_id[:8]}...")
    except Exception as e:
        logger.error(f"Background save error: {e}")


# =============================================================================
# ROUTES
# =============================================================================

@app.get("/health")
async def health():
    return {"status": "healthy", "version": "2.1.0", "ts": datetime.utcnow().isoformat()}


@app.post("/api/scan", response_model=List[LeadResult])
@limiter.limit("10/minute")     # Max 10 scans/min per IP
async def scan_leads(
    request: Request,
    req: ScanRequest,
    background_tasks: BackgroundTasks,
    current_user: dict = Depends(get_current_user)
):
    user_id = current_user["id"]

    # Sanitize inputs
    keyword = sanitize_keyword(req.keyword)
    icp = sanitize_icp(req.icp_description)

    # Check credits
    user_data = supabase.table("users").select("credits,plan").eq("id", user_id).single().execute()
    if not user_data.data or user_data.data["credits"] < 1:
        raise HTTPException(402, detail={
            "error": "insufficient_credits",
            "message": "No credits remaining. Please upgrade your plan.",
            "upgrade_url": "/pricing"
        })

    # Collect posts
    all_posts = []
    if "reddit" in req.sources:
        all_posts.extend(await scrape_reddit(keyword))
    if "hackernews" in req.sources:
        all_posts.extend(await scrape_hackernews(keyword))

    if not all_posts:
        raise HTTPException(404, detail={
            "error": "no_posts_found",
            "message": f"No recent posts found for '{keyword}'. Try broader keywords."
        })

    # AI Scoring
    scored_leads = await score_leads_with_ai(all_posts, icp)

    # Save in background
    background_tasks.add_task(save_leads_and_deduct_credit, user_id, keyword, scored_leads)

    return [
        LeadResult(
            post_id=lead["id"],
            title=lead["title"],
            url=lead["url"],
            subreddit=lead.get("subreddit"),
            score=lead["ai_score"],
            pain_points=lead["pain_points"],
            suggested_reply=lead["suggested_reply"],
            source=lead.get("source", "reddit"),
        )
        for lead in scored_leads
    ]


@app.get("/api/leads")
@limiter.limit("30/minute")
async def get_leads(
    request: Request,
    page: int = 1,
    per_page: int = 20,
    min_score: int = 0,
    current_user: dict = Depends(get_current_user)
):
    # Clamp values to prevent abuse
    page = max(1, min(page, 1000))
    per_page = max(1, min(per_page, 50))
    min_score = max(0, min(min_score, 100))

    user_id = current_user["id"]
    offset = (page - 1) * per_page

    result = (
        supabase.table("leads")
        .select("*", count="exact")
        .eq("user_id", user_id)
        .gte("ai_score", min_score)
        .order("created_at", desc=True)
        .range(offset, offset + per_page - 1)
        .execute()
    )
    return {
        "leads": result.data,
        "total": result.count,
        "page": page,
        "per_page": per_page,
        "pages": (result.count + per_page - 1) // per_page if result.count else 0
    }


@app.get("/api/me", response_model=UserProfile)
@limiter.limit("30/minute")
async def get_profile(request: Request, current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]
    user = supabase.table("users").select("*").eq("id", user_id).single().execute()
    if not user.data:
        raise HTTPException(404, "User profile not found")

    month_start = datetime.utcnow().replace(day=1, hour=0, minute=0, second=0).isoformat()
    scans = supabase.table("scans").select("id", count="exact").eq("user_id", user_id).gte("created_at", month_start).execute()

    return UserProfile(
        id=user_id,
        email=user.data["email"],
        credits=user.data["credits"],
        plan=user.data["plan"],
        scans_this_month=scans.count or 0,
    )


@app.post("/api/checkout")
@limiter.limit("5/minute")
async def create_checkout(
    request: Request,
    req: CheckoutRequest,
    current_user: dict = Depends(get_current_user)
):
    plan = req.plan.lower()
    price_id = STRIPE_PRICE_IDS.get(plan)
    if not price_id:
        raise HTTPException(500, f"Price ID not configured for plan: {plan}")

    try:
        user_data = supabase.table("users").select("stripe_customer_id").eq("id", current_user["id"]).single().execute()
        stripe_customer_id = user_data.data.get("stripe_customer_id") if user_data.data else None

        if not stripe_customer_id:
            customer = stripe.Customer.create(
                email=current_user["email"],
                metadata={"supabase_user_id": current_user["id"]}
            )
            stripe_customer_id = customer.id
            supabase.table("users").update(
                {"stripe_customer_id": stripe_customer_id}
            ).eq("id", current_user["id"]).execute()

        session = stripe.checkout.Session.create(
            customer=stripe_customer_id,
            payment_method_types=["card"],
            mode="subscription",
            line_items=[{"price": price_id, "quantity": 1}],
            success_url=f"{os.getenv('FRONTEND_URL')}/dashboard?payment=success&plan={plan}",
            cancel_url=f"{os.getenv('FRONTEND_URL')}/pricing?payment=cancelled",
            metadata={"user_id": current_user["id"], "plan": plan},
            subscription_data={"metadata": {"user_id": current_user["id"], "plan": plan}},
            allow_promotion_codes=True,
        )
        return {"url": session.url, "session_id": session.id}

    except stripe.error.StripeError as e:
        logger.error(f"Stripe error: {type(e).__name__}")
        raise HTTPException(500, "Payment error. Please try again.")


@app.post("/api/webhook/stripe")
async def stripe_webhook(request: Request):
    payload = await request.body()
    sig_header = request.headers.get("stripe-signature")

    if not sig_header:
        raise HTTPException(400, "Missing Stripe signature")

    try:
        event = stripe.Webhook.construct_event(payload, sig_header, STRIPE_WEBHOOK_SECRET)
    except stripe.error.SignatureVerificationError:
        logger.warning("Invalid Stripe webhook signature")
        raise HTTPException(400, "Invalid webhook signature")

    logger.info(f"Stripe event: {event['type']}")

    if event["type"] == "checkout.session.completed":
        session = event["data"]["object"]
        user_id = session["metadata"].get("user_id")
        plan = session["metadata"].get("plan")
        if user_id and plan:
            credits = PLAN_CREDITS.get(plan, 5)
            supabase.table("users").update({
                "plan": plan,
                "credits": credits,
                "stripe_subscription_id": session.get("subscription"),
            }).eq("id", user_id).execute()

    elif event["type"] == "invoice.payment_succeeded":
        invoice = event["data"]["object"]
        subscription_id = invoice.get("subscription")
        if subscription_id:
            sub = stripe.Subscription.retrieve(subscription_id)
            user_id = sub["metadata"].get("user_id")
            plan = sub["metadata"].get("plan")
            if user_id and plan:
                credits = PLAN_CREDITS.get(plan, 5)
                supabase.table("users").update({"credits": credits}).eq("id", user_id).execute()

    elif event["type"] in ["customer.subscription.deleted", "customer.subscription.paused"]:
        subscription = event["data"]["object"]
        user_id = subscription["metadata"].get("user_id")
        if user_id:
            supabase.table("users").update({"plan": "free", "credits": 0}).eq("id", user_id).execute()

    return {"received": True}


@app.post("/api/portal")
@limiter.limit("5/minute")
async def billing_portal(request: Request, current_user: dict = Depends(get_current_user)):
    user_data = supabase.table("users").select("stripe_customer_id").eq("id", current_user["id"]).single().execute()
    customer_id = user_data.data.get("stripe_customer_id") if user_data.data else None
    if not customer_id:
        raise HTTPException(404, "No billing account found")

    session = stripe.billing_portal.Session.create(
        customer=customer_id,
        return_url=f"{os.getenv('FRONTEND_URL')}/dashboard/settings"
    )
    return {"url": session.url}


@app.get("/api/analytics")
@limiter.limit("20/minute")
async def get_analytics(request: Request, current_user: dict = Depends(get_current_user)):
    user_id = current_user["id"]
    month_ago = (datetime.utcnow() - timedelta(days=30)).isoformat()

    scans = supabase.table("scans").select("*").eq("user_id", user_id).gte("created_at", month_ago).execute()
    leads = supabase.table("leads").select("keyword,ai_score").eq("user_id", user_id).gte("created_at", month_ago).execute()

    keyword_stats = {}
    for lead in (leads.data or []):
        kw = lead["keyword"]
        if kw not in keyword_stats:
            keyword_stats[kw] = {"count": 0, "scores": []}
        keyword_stats[kw]["count"] += 1
        keyword_stats[kw]["scores"].append(lead["ai_score"])

    top_keywords = sorted(
        [{"keyword": k, "count": v["count"], "avg_score": round(sum(v["scores"]) / len(v["scores"]))}
         for k, v in keyword_stats.items()],
        key=lambda x: x["avg_score"],
        reverse=True
    )[:10]

    return {
        "scans_last_30d": len(scans.data or []),
        "leads_last_30d": len(leads.data or []),
        "avg_score": round(sum(l["ai_score"] for l in (leads.data or [])) / max(len(leads.data or []), 1)),
        "top_keywords": top_keywords,
    }


# =============================================================================
# ERROR HANDLERS
# =============================================================================

@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": True, "status_code": exc.status_code, "detail": exc.detail}
    )


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled error: {type(exc).__name__}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"error": True, "message": "Internal server error"}
    )