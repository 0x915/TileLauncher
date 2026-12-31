"""TileFlow 模拟启动后端。

职责：
1. 接收前端传来的启动请求（磁贴 / 应用列表 / 快捷面板）；
2. 在终端与日志文件中打印结构化启动日志；
3. 返回模拟启动状态（running / failed），不真正启动任何本机程序。

启动方式（在项目根目录）：
    python -m uvicorn backend.main:app --host 127.0.0.1 --port 8765
"""

from __future__ import annotations

import asyncio
import random
import time
import uuid
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
LOG_DIR = BASE_DIR / "logs"
LOG_FILE = LOG_DIR / "launcher.log"
LOG_DIR.mkdir(parents=True, exist_ok=True)

MAX_LOG_ENTRIES = 200
log_buffer: deque[dict[str, Any]] = deque(maxlen=MAX_LOG_ENTRIES)

app = FastAPI(
    title="TileFlow Simulated Launcher Backend",
    description="接收启动请求、打印日志并返回模拟启动状态；不会真正启动本机程序。",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ActionPayload(BaseModel):
    type: Literal["app", "url", "command", "folder"] = "app"
    target: str = ""
    args: str | None = None


class LaunchRequest(BaseModel):
    tileId: str | None = None
    clusterId: str | None = None
    title: str = Field(min_length=1, max_length=120)
    icon: str | None = None
    source: Literal["tile", "applist", "rail", "test"] = "tile"
    action: ActionPayload
    clientTime: str | None = None


class LaunchResponse(BaseModel):
    requestId: str
    status: Literal["running", "failed"]
    simulated: bool = True
    message: str
    launchedAt: str
    durationMs: int
    pid: int | None = None
    target: str
    title: str


class LogEntry(BaseModel):
    id: str
    requestId: str
    timestamp: str
    title: str
    source: str
    actionType: str
    target: str
    args: str | None = None
    status: Literal["running", "failed"]
    message: str
    durationMs: int
    pid: int | None = None
    line: str


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "tileflow-simulated-launcher"
    simulated: bool = True
    version: str = "1.0.0"
    time: str


class LogsResponse(BaseModel):
    entries: list[LogEntry]
    backendTime: str


def _now() -> datetime:
    return datetime.now().astimezone()


def _print_and_store_log(entry: dict[str, Any]) -> None:
    """同时输出到后端终端、内存环形缓冲区与日志文件。"""
    line = entry["line"]
    print(line, flush=True)
    log_buffer.appendleft(entry)
    try:
        with LOG_FILE.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")
    except OSError as exc:  # 日志文件不可写不应影响接口返回
        print(f"[tileflow] 无法写入日志文件 {LOG_FILE}: {exc}", flush=True)


@app.get("/api/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(time=_now().isoformat())


@app.post("/api/launch", response_model=LaunchResponse)
async def launch(payload: LaunchRequest) -> LaunchResponse:
    """模拟启动：延时后返回 running 或 failed，并打印完整日志。"""
    started = time.perf_counter()
    request_id = uuid.uuid4().hex[:12]
    launched_at = _now().isoformat()

    # 模拟进程启动耗时，让前端的“启动中”状态可被观察到
    await asyncio.sleep(random.uniform(0.32, 0.62))

    target = payload.action.target.strip()
    args = (payload.action.args or "").strip() or None
    haystack = " ".join(part for part in (target, args or "") if part).lower()

    if not target:
        status: Literal["running", "failed"] = "failed"
        pid: int | None = None
        message = "未配置启动目标：模拟启动失败"
    elif "fail" in haystack or "error" in haystack or "denied" in haystack:
        # 方便演示失败状态：目标或参数包含 fail / error / denied 时返回 failed
        status = "failed"
        pid = None
        message = f"模拟启动失败：目标或参数包含失败标记（{target}）"
    else:
        status = "running"
        pid = random.randint(1200, 65000)
        message = f"已模拟启动「{payload.title}」"

    duration_ms = max(1, int((time.perf_counter() - started) * 1000))
    args_text = args if args else "-"
    timestamp_text = _now().strftime("%Y-%m-%d %H:%M:%S")
    log_line = (
        f"[{timestamp_text}] [launch][{status}] req={request_id} source={payload.source} "
        f'title="{payload.title}" action={payload.action.type} target="{target or "<empty>"}" '
        f'args="{args_text}" pid={pid if pid is not None else "-"} duration={duration_ms}ms :: {message}'
    )

    entry: dict[str, Any] = {
        "id": request_id,
        "requestId": request_id,
        "timestamp": launched_at,
        "title": payload.title,
        "source": payload.source,
        "actionType": payload.action.type,
        "target": target,
        "args": args,
        "status": status,
        "message": message,
        "durationMs": duration_ms,
        "pid": pid,
        "line": log_line,
    }
    _print_and_store_log(entry)

    return LaunchResponse(
        requestId=request_id,
        status=status,
        simulated=True,
        message=message,
        launchedAt=launched_at,
        durationMs=duration_ms,
        pid=pid,
        target=target,
        title=payload.title,
    )


@app.get("/api/logs", response_model=LogsResponse)
async def get_logs(limit: int = Query(default=80, ge=1, le=MAX_LOG_ENTRIES)) -> LogsResponse:
    entries = list(log_buffer)[:limit]
    return LogsResponse(entries=entries, backendTime=_now().isoformat())


# 生产模式下如果已经执行过 `npm run build`，后端会同时托管前端静态文件。
DIST_DIR = PROJECT_ROOT / "dist"
if DIST_DIR.exists() and (DIST_DIR / "index.html").exists():
    app.mount("/", StaticFiles(directory=str(DIST_DIR), html=True), name="tileflow-frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8765)
