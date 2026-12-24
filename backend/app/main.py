import logging, asyncio, time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from .models import Base, engine, exports, os

logging.basicConfig(level=logging.INFO)


async def cleanup():
    while True:
        for path in exports.glob("*.tmp"):
            if path.stat().st_mtime < time.time() - 86400:
                path.unlink(missing_ok=True)
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(app):
    Base.metadata.create_all(engine)
    task = asyncio.create_task(cleanup())
    yield
    task.cancel()


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("ORIGIN", "http://localhost:5173")],
    expose_headers=["X-Report"],
    allow_methods=["GET", "POST", "DELETE", "PUT"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(Exception)
async def error(req: Request, exc: Exception):
    logging.exception("Operation failed")
    return JSONResponse(
        {
            "detail": "Operation failed. Check the file, selected columns and server log."
        },
        500,
    )


@app.get("/api/health")
def health():
    return {"ok": True}


from .routers.api import r

app.include_router(r)

from .routers.studio import r as studio

app.include_router(studio)
