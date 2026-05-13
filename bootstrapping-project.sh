#!/usr/bin/env bash
# =============================================================================
#  Project Bootstrap TUI
#  Interactive checklist-based project scaffolding tool.
#  Pure bash 4+, ANSI escape codes, no external TUI dependencies.
#  Requirements: bash 4+, git, node (nvm), pnpm. FastAPI: conda (+ pip trong env).
# =============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT_NAME="$(basename "$0")"

# -----------------------------------------------------------------------------
# 1. GLOBAL STATE
# -----------------------------------------------------------------------------
PROJECT_NAME=""
PROJECT_DIR=""
USE_EXISTING_DIR=false
# Generated repo layout: Node + Python backends live under server/
SERVER_APP="server/app-server"
SERVER_AI="server/ai-server"
CURSOR_POS=0
# Git: optional remote; empty = no remote. GIT_REMOTE_PROTO: ssh | https | as_is
GIT_REMOTE_URL=""
GIT_REMOTE_PROTO=""
# .cursor: optional GitHub (or any git) URL to shallow-clone and copy rules/ + skills/
CURSOR_RULES_GIT_URL=""
# Same as GIT_REMOTE_PROTO: ssh | https | as_is — chosen via TUI before pasting rules URL
CURSOR_RULES_PROTO=""
# FastAPI + conda: filled by prompt_fastapi_conda() when be_fastapi is on
FASTAPI_CONDA_ENV_NAME=""
FASTAPI_CONDA_PYTHON=""
ORIG_STTY=""
# Ephemeral: filled by tui_radio_menu_pick() before reading choice
TUI_MENU_TITLE=""
TUI_MENU_LABELS=()
TUI_MENU_VALUES=()
TUI_MENU_HINT=""
TUI_MENU_INDEX=0
# Starting row for tui_radio_menu_pick (0-based); reset after use
TUI_MENU_DEFAULT_INDEX=0
# Real terminal for TUI when stdout is piped or differs from keyboard (e.g. Ubuntu external terminal quirks)
TTY_DEV=""
UI_OUT=/dev/stdout
TERM_ROWS=24
TERM_COLS=80
# Set by read_key (avoid $(read_key) subshell — breaks Space on some terminals)
READ_KEY=""
# Optional: duplicate stdin fd for checklist reads (set in checklist_loop; avoids fd 0 quirks)
READ_KEY_FD=""
# Set by summary_loop (do not use $(summary_loop) — subshell breaks TTY / traps on some setups)
SUMMARY_LOOP_RESULT=""
TUI_ALT_SCREEN_DEPTH=0
# Set to 1 after q/back from FE deps or radio menu — next checklist read_key drains tty garbage (CSI tail).
BOOTSTRAP_WANTS_INPUT_DRAIN=0
# Dynamic TUI page labels (set by compute_tui_pages before rendering trang 1–4)
TUI_PAGE_TOTAL=1
TUI_PAGE_FE=0
TUI_PAGE_NODE=0
TUI_PAGE_PY=0

# -----------------------------------------------------------------------------
# 2. COLORS & UI CONSTANTS  ($'...' = interpreted at definition time)
# -----------------------------------------------------------------------------
RST=$'\033[0m'
BOLD=$'\033[1m'
DIM=$'\033[2m'
FG_RED=$'\033[31m'
FG_GREEN=$'\033[32m'
FG_YELLOW=$'\033[33m'
FG_BLUE=$'\033[34m'
FG_MAGENTA=$'\033[35m'
FG_CYAN=$'\033[36m'
FG_WHITE=$'\033[37m'

declare -A GRP_CLR=(
  [Frontend]="$FG_CYAN"
  [Backend]="$FG_YELLOW"
  [AI_RAG]="$FG_MAGENTA"
  [Database]="$FG_GREEN"
  [Project]="$FG_BLUE"
  [FE_Deps]="$FG_CYAN"
  [BE_Node_Deps]="$FG_YELLOW"
  [BE_Py_Deps]="$FG_MAGENTA"
)
declare -A GRP_LBL=(
  [Frontend]="FRONTEND"
  [Backend]="BACKEND"
  [AI_RAG]="AI / RAG"
  [Database]="DATABASE"
  [Project]="PROJECT"
  [FE_Deps]="FRONTEND DEPENDENCIES"
  [BE_Node_Deps]="NODE.JS BACKEND DEPS"
  [BE_Py_Deps]="PYTHON BACKEND DEPS"
)

# -----------------------------------------------------------------------------
# 3. UTILITY FUNCTIONS
# -----------------------------------------------------------------------------
# Đợi Enter — ưu tiên TTY_DEV rồi /dev/tty (Cursor/IDE thường đóng stdin nhưng vẫn đọc được /dev/tty).
bootstrap_read_enter() {
  local prompt="${1:-Nhấn Enter…}"
  printf '\n  %s\n' "${DIM}${prompt}${RST}" >&2
  printf '\n  %s\n' "${DIM}${prompt}${RST}" >"${UI_OUT:-/dev/stdout}" 2>/dev/null || true
  local rin=/dev/stdin
  if [[ -n "${TTY_DEV:-}" ]] && [[ -r "$TTY_DEV" ]]; then
    rin="$TTY_DEV"
  elif [[ -c /dev/tty ]] && [[ -r /dev/tty ]]; then
    rin=/dev/tty
  fi
  IFS= read -r _ <"$rin" 2>/dev/null || true
}

die() {
  term_alt_screen_force_leave 2>/dev/null
  restore_term 2>/dev/null
  printf '\n  %s\n\n' "${FG_RED}${BOLD}ERROR: $*${RST}" >&2
  bootstrap_read_enter "Nhấn Enter để đóng (đọc thông báo lỗi phía trên)…"
  exit 1
}
step() { printf '  %s\n' "${FG_GREEN}▸${RST} ${BOLD}$1${RST}"; }
need_cmd() { command -v "$1" &>/dev/null || die "Missing required command: $1"; }

# Retry `pnpm dlx …` when registry/DNS flakes (EAI_AGAIN, ETIMEDOUT, ERR_PNPM_META_FETCH_FAIL).
# Optional: NPM_CONFIG_REGISTRY / npm_config_registry (mirror). Override attempts: BOOTSTRAP_PNPM_DLX_RETRIES.
# Caller may prefix env (e.g. _VITE_TEST_CLI=1) so child CLIs skip install/dev — see create-vite below.
bootstrap_pnpm_dlx_retry() {
  local max="${BOOTSTRAP_PNPM_DLX_RETRIES:-5}"
  local i=1 wait_sec
  export PNPM_FETCH_RETRIES="${PNPM_FETCH_RETRIES:-10}"
  export PNPM_FETCH_RETRY_MINTIMEOUT="${PNPM_FETCH_RETRY_MINTIMEOUT:-20000}"
  while (( i <= max )); do
    if CI=1 pnpm dlx "$@"; then
      return 0
    fi
    (( i == max )) && return 1
    wait_sec=$(( 5 + 10 * (i - 1) ))
    printf '  %s\n' "${FG_YELLOW}WARN:${RST} pnpm dlx thất bại (lần ${i}/${max}) — đợi ${wait_sec}s rồi thử lại… ${DIM}(DNS/registry: kiểm tra mạng hoặc \`export NPM_CONFIG_REGISTRY=https://registry.npmmirror.com\`)${RST}" >&2
    sleep "$wait_sec"
    ((i++)) || true
  done
  return 1
}

# --- Terminal size & full clear (resize-aware layout) ---
term_refresh_size() {
  local sz
  if [[ -n "${TTY_DEV:-}" ]] && sz=$(stty size -F "$TTY_DEV" 2>/dev/null); then
    read -r TERM_ROWS TERM_COLS <<< "$sz"
  elif [[ -t 0 ]] && sz=$(stty size 2>/dev/null); then
    read -r TERM_ROWS TERM_COLS <<< "$sz"
  elif [[ -n "${COLUMNS:-}" ]] && [[ "${COLUMNS}" =~ ^[0-9]+$ ]]; then
    TERM_COLS=$COLUMNS
    if [[ -n "${LINES:-}" ]] && [[ "${LINES}" =~ ^[0-9]+$ ]]; then
      TERM_ROWS=$LINES
    elif r=$(tput lines 2>/dev/null) && [[ "$r" =~ ^[0-9]+$ ]]; then
      TERM_ROWS=$r
    else
      TERM_ROWS=24
    fi
  elif c=$(tput cols 2>/dev/null) && [[ "$c" =~ ^[0-9]+$ ]]; then
    TERM_COLS=$c
    if [[ -n "${LINES:-}" ]] && [[ "${LINES}" =~ ^[0-9]+$ ]]; then
      TERM_ROWS=$LINES
    elif r=$(tput lines 2>/dev/null) && [[ "$r" =~ ^[0-9]+$ ]]; then
      TERM_ROWS=$r
    else
      TERM_ROWS=24
    fi
  else
    TERM_COLS=80
    TERM_ROWS=24
  fi
  (( TERM_COLS < 40 )) && TERM_COLS=40
  (( TERM_ROWS < 8 ))  && TERM_ROWS=8
}

clear_screen_full() {
  # 3J: clear scrollback (xterm / many emulators); 2J: clear visible screen — always to UI_OUT (often /dev/tty)
  local out="${UI_OUT:-/dev/stdout}"
  printf '\033[3J\033[H\033[2J' >"$out" 2>/dev/null || printf '\033[H\033[2J' >"$out"
}

# Alternate screen: toàn bộ TUI không “dính” scrollback buffer chính — giống tool CLI chuyên dụng.
# Tắt hoàn toàn: BOOTSTRAP_NO_ALT_SCREEN=1. Khi UI_OUT là file (selftest) thì không bật.
tui_can_alt_screen() {
  [[ "${BOOTSTRAP_NO_ALT_SCREEN:-}" == 1 ]] && return 1
  local u="${UI_OUT:-/dev/stdout}"
  [[ "$u" == /dev/tty ]] && return 0
  [[ "$u" == /dev/stdout ]] && [[ -t 1 ]] && return 0
  return 1
}

term_alt_screen_enter() {
  tui_can_alt_screen || return 0
  (( TUI_ALT_SCREEN_DEPTH++ )) || true
  (( TUI_ALT_SCREEN_DEPTH > 1 )) && return 0
  local out="${UI_OUT:-/dev/stdout}"
  printf '\033[?1049h\033[H' >"$out" 2>/dev/null || true
}

term_alt_screen_leave() {
  tui_can_alt_screen || { TUI_ALT_SCREEN_DEPTH=0; return 0; }
  (( TUI_ALT_SCREEN_DEPTH > 0 )) && (( TUI_ALT_SCREEN_DEPTH-- )) || true
  (( TUI_ALT_SCREEN_DEPTH > 0 )) && return 0
  local out="${UI_OUT:-/dev/stdout}"
  printf '\033[?1049l' >"$out" 2>/dev/null || true
}

term_alt_screen_force_leave() {
  TUI_ALT_SCREEN_DEPTH=0
  local out="${UI_OUT:-/dev/stdout}"
  printf '\033[?1049l' >"$out" 2>/dev/null || true
}

# Repeat single-byte character n times (for rules)
ui_rule_line() {
  local n="$1"
  (( n < 8 )) && n=8
  local out=""
  for ((i = 0; i < n; i++)); do out+='─'; done
  printf '%s' "$out"
}

# -----------------------------------------------------------------------------
# 4. CHECKLIST DATA STRUCTURE
# Parallel arrays — each index is one item.
#   GRP  = group key (Frontend, Backend, …)
#   TYP  = subheader | radio | check
#   RGR  = radio-group name (items sharing a name are mutually exclusive)
#   ID   = unique item id
#   LBL  = display label
#   SEL  = on | off  (current state)
#   DEP  = id of another item that must be "on" for this item to be visible
# -----------------------------------------------------------------------------
ITEM_GRP=()
ITEM_TYP=()
ITEM_RGR=()
ITEM_ID=()
ITEM_LBL=()
ITEM_SEL=()
ITEM_DEP=()

_add() {
  local i=${#ITEM_ID[@]}
  ITEM_GRP[$i]="$1"; ITEM_TYP[$i]="$2"; ITEM_RGR[$i]="$3"
  ITEM_ID[$i]="$4";  ITEM_LBL[$i]="$5"; ITEM_SEL[$i]="$6"
  ITEM_DEP[$i]="${7:-}"
}

init_checklist() {
  # ── Frontend ──────────────────────────────────────────────────────────────
  _add Frontend subheader ""       sh_fw      "Framework"            off
  _add Frontend radio     fe_fw    fe_nextjs   "Next.js (App Router)" off
  _add Frontend radio     fe_fw    fe_vite     "React + Vite (SPA)"   off
  _add Frontend radio     fe_fw    fe_skip     "Skip Frontend"        on
  _add Frontend subheader ""       sh_node_fe "Node.js (client)"     off
  _add Frontend radio     node_fe  fe_n_cur   "Current (nvm)"        on
  _add Frontend radio     node_fe  fe_n_18    "v18 LTS"              off
  _add Frontend radio     node_fe  fe_n_20    "v20 LTS"              off
  _add Frontend radio     node_fe  fe_n_22    "v22 LTS"              off
  _add Frontend radio     node_fe  fe_n_24    "v24 LTS"              off

  # ── Backend ───────────────────────────────────────────────────────────────
  _add Backend  check     ""       be_express  "Express (app-server)" off
  _add Backend  check     ""       be_fastapi  "FastAPI (ai-server)"  off
  _add Backend  subheader ""       sh_node_srv "Node.js (app-server)" off be_express
  _add Backend  radio     node_srv srv_n_cur   "Current (nvm)"        on  be_express
  _add Backend  radio     node_srv srv_n_18   "v18 LTS"              off be_express
  _add Backend  radio     node_srv srv_n_20   "v20 LTS"              off be_express
  _add Backend  radio     node_srv srv_n_22   "v22 LTS"              off be_express
  _add Backend  radio     node_srv srv_n_24   "v24 LTS"              off be_express

  # ── AI / RAG  (visible only when be_fastapi is on) ────────────────────────
  _add AI_RAG   check     ""       rag_enable  "Enable RAG pipeline"       off be_fastapi
  _add AI_RAG   subheader ""       sh_vdb      "Vector Database"           off rag_enable
  _add AI_RAG   radio     rag_vdb  rag_pgvec   "pgvector (PostgreSQL)"     on  rag_enable
  _add AI_RAG   radio     rag_vdb  rag_chroma  "Chroma"                    off rag_enable
  _add AI_RAG   radio     rag_vdb  rag_pine    "Pinecone"                  off rag_enable
  _add AI_RAG   radio     rag_vdb  rag_qdrant  "Qdrant"                    off rag_enable
  _add AI_RAG   subheader ""       sh_rfw      "RAG Framework"             off rag_enable
  _add AI_RAG   radio     rag_fw   rag_lc      "LangChain"                 on  rag_enable
  _add AI_RAG   radio     rag_fw   rag_li      "LlamaIndex"                off rag_enable

  # ── Database ──────────────────────────────────────────────────────────────
  _add Database check     ""       db_pg       "PostgreSQL"                off
  _add Database check     ""       db_mongo    "MongoDB"                   off
  _add Database check     ""       db_sqlite   "SQLite"                    off

  # ── Project ───────────────────────────────────────────────────────────────
  _add Project  check     ""       prj_git     "Git init"                  on
  _add Project  check     ""       prj_cursor  ".cursor (clone rules repo)" off
  _add Project  check     ""       prj_docker  "Docker Compose"            off
  _add Project  check     ""       prj_minio   "MinIO (object storage)"    off
  _add Project  check     ""       prj_redis   "Redis (cache/queue)"       off
}

# Index where FE / BE deps checklist blocks start (set by init_*_deps_checklist)
FE_DEPS_START_IDX=0
BE_NODE_DEPS_START_IDX=0
BE_PY_DEPS_START_IDX=0

init_fe_deps_checklist() {
  FE_DEPS_START_IDX=${#ITEM_ID[@]}

  # ── State Management (radio) ──
  _add FE_Deps subheader ""         sh_fd_state    "State Management"                    off
  _add FE_Deps radio     fe_state   fds_zustand    "Zustand"                             on
  _add FE_Deps radio     fe_state   fds_redux      "Redux Toolkit"                       off
  _add FE_Deps radio     fe_state   fds_jotai      "Jotai"                               off
  _add FE_Deps radio     fe_state   fds_nostate    "Không cài"                           off

  # ── Data Fetching (radio) ──
  _add FE_Deps subheader ""         sh_fd_fetch    "Data Fetching"                       off
  _add FE_Deps radio     fe_fetch   fdf_rquery     "@tanstack/react-query"               on
  _add FE_Deps radio     fe_fetch   fdf_swr        "SWR"                                 off
  _add FE_Deps radio     fe_fetch   fdf_nofetch    "Không cài"                           off

  # ── Form Handling (checkbox) ──
  _add FE_Deps subheader ""         sh_fd_form     "Form Handling"                       off
  _add FE_Deps check     ""         fdform_rhf     "react-hook-form + zod + resolvers"   on

  # ── Routing — only relevant for Vite (dep: fe_vite) ──
  _add FE_Deps subheader ""         sh_fd_router   "Routing (Vite)"                      off fe_vite
  _add FE_Deps radio     fe_router  fdr_rrdom      "react-router-dom"                    on  fe_vite
  _add FE_Deps radio     fe_router  fdr_tanrouter  "@tanstack/react-router"              off fe_vite

  # ── Styling (checkbox) ──
  _add FE_Deps subheader ""         sh_fd_style    "Styling"                             off
  _add FE_Deps check     ""         fdstyle_tw     "Tailwind CSS"                        on

  # ── UI Library (radio) ──
  _add FE_Deps subheader ""         sh_fd_uilib    "UI Library"                          off
  _add FE_Deps radio     fe_uilib   fdu_shadcn     "shadcn/ui"                           off
  _add FE_Deps radio     fe_uilib   fdu_antd       "Ant Design"                          off
  _add FE_Deps radio     fe_uilib   fdu_mui        "MUI (Material UI)"                   off
  _add FE_Deps radio     fe_uilib   fdu_none       "Không cài"                           on
}

init_be_node_deps_checklist() {
  BE_NODE_DEPS_START_IDX=${#ITEM_ID[@]}

  _add BE_Node_Deps subheader ""       sh_be_orm    "ORM / DB client"                     off be_express
  _add BE_Node_Deps radio     be_orm   be_orm_prisma   "@prisma/client + Prisma CLI"        on  be_express
  _add BE_Node_Deps radio     be_orm   be_orm_drizzle  "Drizzle ORM + drizzle-kit"          off be_express
  _add BE_Node_Deps radio     be_orm   be_orm_typeorm  "TypeORM + reflect-metadata"         off be_express
  _add BE_Node_Deps radio     be_orm   be_orm_knex     "Knex.js"                            off be_express
  _add BE_Node_Deps radio     be_orm   be_orm_none     "Không thêm ORM"                     off be_express

  _add BE_Node_Deps subheader ""       sh_be_auth   "Authentication"                     off be_express
  _add BE_Node_Deps radio     be_auth  be_auth_passport "Passport.js"                     off be_express
  _add BE_Node_Deps radio     be_auth  be_auth_jose     "jose (JWT / JWE)"                off be_express
  _add BE_Node_Deps radio     be_auth  be_auth_none     "Không cài"                       on  be_express

  _add BE_Node_Deps subheader ""       sh_be_val    "Validation"                         off be_express
  _add BE_Node_Deps radio     be_val   be_val_zod       "Zod"                             on  be_express
  _add BE_Node_Deps radio     be_val   be_val_joi       "Joi"                             off be_express
  _add BE_Node_Deps radio     be_val   be_val_none      "Không cài"                       off be_express

  _add BE_Node_Deps subheader ""       sh_be_http   "HTTP client"                        off be_express
  _add BE_Node_Deps radio     be_http  be_http_axios    "Axios"                           off be_express
  _add BE_Node_Deps radio     be_http  be_http_ky       "ky"                              off be_express
  _add BE_Node_Deps radio     be_http  be_http_none     "Không cài"                       on  be_express

  _add BE_Node_Deps subheader ""       sh_be_log    "Logging"                            off be_express
  _add BE_Node_Deps radio     be_log   be_log_pino      "Pino + pino-http"                off be_express
  _add BE_Node_Deps radio     be_log   be_log_winston   "Winston"                         off be_express
  _add BE_Node_Deps radio     be_log   be_log_none      "Không cài"                       on  be_express

  _add BE_Node_Deps subheader ""       sh_be_edge   "HTTP edge / security"               off be_express
  _add BE_Node_Deps check     ""       be_pkg_cors      "cors"                            on  be_express
  _add BE_Node_Deps check     ""       be_pkg_rl        "express-rate-limit"              on  be_express
  _add BE_Node_Deps check     ""       be_pkg_helmet    "helmet"                          on  be_express

  _add BE_Node_Deps subheader ""       sh_be_docs   "API docs (Swagger)"                 off be_express
  _add BE_Node_Deps check     ""       be_pkg_swagger   "swagger-ui-express + swagger-jsdoc" on be_express

  _add BE_Node_Deps subheader ""       sh_be_queue  "Job queue (Redis)"                  off be_express
  _add BE_Node_Deps radio     be_queue be_queue_bullmq  "BullMQ + ioredis"                off prj_redis
  _add BE_Node_Deps radio     be_queue be_queue_none    "Không cài"                       on  be_express

  _add BE_Node_Deps subheader ""       sh_be_mail   "Email"                              off be_express
  _add BE_Node_Deps radio     be_mail  be_mail_nodemailer "Nodemailer"                    off be_express
  _add BE_Node_Deps radio     be_mail  be_mail_none       "Không cài"                     on  be_express

  _add BE_Node_Deps subheader ""       sh_be_test   "Testing"                            off be_express
  _add BE_Node_Deps check     ""       be_pkg_supertest "supertest (integration)"        on  be_express
}

init_be_py_deps_checklist() {
  BE_PY_DEPS_START_IDX=${#ITEM_ID[@]}

  _add BE_Py_Deps subheader ""       sh_py_orm    "ORM / database"                       off be_fastapi
  _add BE_Py_Deps radio     py_orm   py_orm_sa        "SQLAlchemy + Alembic (mở rộng)"     on  be_fastapi
  _add BE_Py_Deps radio     py_orm   py_orm_sqlmodel  "SQLModel"                           off be_fastapi
  _add BE_Py_Deps radio     py_orm   py_orm_tortoise  "Tortoise ORM + aerich"              off be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_auth   "Authentication"                       off be_fastapi
  _add BE_Py_Deps radio     py_auth  py_auth_jose     "python-jose + passlib + bcrypt"   off be_fastapi
  _add BE_Py_Deps radio     py_auth  py_auth_authlib  "Authlib"                           off be_fastapi
  _add BE_Py_Deps radio     py_auth  py_auth_none     "Không cài"                        on  be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_http   "HTTP client"                         off be_fastapi
  _add BE_Py_Deps radio     py_http  py_http_httpx    "httpx (async)"                    on  be_fastapi
  _add BE_Py_Deps radio     py_http  py_http_aiohttp  "aiohttp"                          off be_fastapi
  _add BE_Py_Deps radio     py_http  py_http_none     "Không cài"                       off be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_queue  "Task queue"                           off be_fastapi
  _add BE_Py_Deps radio     py_queue py_queue_celery  "Celery + redis"                   off be_fastapi
  _add BE_Py_Deps radio     py_queue py_queue_arq     "ARQ (async Redis)"                off be_fastapi
  _add BE_Py_Deps radio     py_queue py_queue_none    "Không cài"                        on  be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_log    "Logging"                              off be_fastapi
  _add BE_Py_Deps radio     py_log   py_log_loguru    "Loguru"                           off be_fastapi
  _add BE_Py_Deps radio     py_log   py_log_structlog "structlog"                        off be_fastapi
  _add BE_Py_Deps radio     py_log   py_log_none      "Không cài"                        on  be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_edge   "API edge"                             off be_fastapi
  _add BE_Py_Deps check     ""       py_pkg_slowapi   "slowapi (rate limit)"             on  be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_docs   "API docs (Swagger)"                   off be_fastapi
  _add BE_Py_Deps check     ""       py_pkg_swagger   "fastapi-offline (/docs không CDN)" on be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_mail   "Email"                                off be_fastapi
  _add BE_Py_Deps radio     py_mail  py_mail_fastmail "fastapi-mail"                     off be_fastapi
  _add BE_Py_Deps radio     py_mail  py_mail_none     "Không cài"                        on  be_fastapi

  _add BE_Py_Deps subheader ""       sh_py_test   "Testing"                              off be_fastapi
  _add BE_Py_Deps check     ""       py_pkg_pytest    "pytest + pytest-asyncio"          on  be_fastapi
}

# Tính số trang TUI phụ (2=FE, 3=Node BE, 4=Python BE) theo lựa chọn hiện tại — gọi trước khi render.
compute_tui_pages() {
  TUI_PAGE_TOTAL=1
  TUI_PAGE_FE=0
  TUI_PAGE_NODE=0
  TUI_PAGE_PY=0
  if is_on fe_nextjs || is_on fe_vite; then ((TUI_PAGE_TOTAL++)); TUI_PAGE_FE=$TUI_PAGE_TOTAL; fi
  if is_on be_express; then ((TUI_PAGE_TOTAL++)); TUI_PAGE_NODE=$TUI_PAGE_TOTAL; fi
  if is_on be_fastapi; then ((TUI_PAGE_TOTAL++)); TUI_PAGE_PY=$TUI_PAGE_TOTAL; fi
}

# -----------------------------------------------------------------------------
# 5. HELPERS
# -----------------------------------------------------------------------------
is_visible() {
  local dep="${ITEM_DEP[$1]}"
  [[ -z "$dep" ]] && return 0
  local j
  for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
    if [[ "${ITEM_ID[$j]}" == "$dep" ]]; then
      [[ "${ITEM_SEL[$j]}" == "on" ]] && is_visible "$j" && return 0
      return 1
    fi
  done
  return 1
}

is_selectable() {
  [[ "${ITEM_TYP[$1]}" == "radio" || "${ITEM_TYP[$1]}" == "check" ]]
}

is_on() {
  local j
  for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
    [[ "${ITEM_ID[$j]}" == "$1" && "${ITEM_SEL[$j]}" == "on" ]] && return 0
  done
  return 1
}

sel_label() {
  local j
  for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
    [[ "${ITEM_RGR[$j]}" == "$1" && "${ITEM_SEL[$j]}" == "on" ]] && { echo "${ITEM_LBL[$j]}"; return; }
  done
  echo "(none)"
}

sel_id() {
  local j
  for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
    [[ "${ITEM_RGR[$j]}" == "$1" && "${ITEM_SEL[$j]}" == "on" ]] && { echo "${ITEM_ID[$j]}"; return; }
  done
}

# -----------------------------------------------------------------------------
# 6. TERMINAL I/O
# -----------------------------------------------------------------------------
save_term() {
  if [[ -n "${TTY_DEV:-}" ]]; then
    ORIG_STTY=$(stty -g -F "$TTY_DEV" 2>/dev/null) || true
  else
    ORIG_STTY=$(stty -g 2>/dev/null) || true
  fi
}
restore_term() {
  if [[ -n "${TTY_DEV:-}" && -n "$ORIG_STTY" ]]; then
    stty -F "$TTY_DEV" "$ORIG_STTY" 2>/dev/null || true
  elif [[ -n "$ORIG_STTY" ]]; then
    stty "$ORIG_STTY" 2>/dev/null || true
  fi
  printf '\033[?25h' >"${UI_OUT:-/dev/stdout}" 2>/dev/null || printf '\033[?25h'
}
cleanup() { term_alt_screen_force_leave 2>/dev/null; restore_term; }

# Xả byte thừa trong buffer (CSI từ alt-screen, focus events…) — tránh lần read_key kế tiếp “ăn” 1 byte rồi phải bấm phím lần 2.
# Nếu truyền fd (duplicate stdin), xả fd trước rồi xả TTY/stdin.
tui_drain_input() {
  local fd="${1:-}" k i tin
  if [[ -n "$fd" ]]; then
    i=0
    while (( i++ < 128 )); do
      IFS= LC_ALL=C read -rs -t 0.001 -n1 -u "$fd" k 2>/dev/null || break
    done
  fi
  tin=/dev/stdin
  if [[ -n "${TTY_DEV:-}" ]] && [[ -r "$TTY_DEV" ]]; then
    tin="$TTY_DEV"
  elif [[ -c /dev/tty ]] && [[ -r /dev/tty ]]; then
    tin=/dev/tty
  fi
  i=0
  while (( i++ < 128 )); do
    IFS= LC_ALL=C read -rs -t 0.001 -n1 k <"$tin" 2>/dev/null || return 0
  done
}

# Read one key from terminal into global READ_KEY (no stdout — safe for TTY + subshell issues).
read_key() {
  READ_KEY="other"
  local k tty_in=/dev/stdin
  [[ -z "${READ_KEY_FD:-}" ]] && [[ -n "${TTY_DEV:-}" ]] && tty_in="$TTY_DEV"
  # -N1: read exactly one byte (Space is not confused with “empty line” like -n1 on some setups)
  if [[ -n "${READ_KEY_FD:-}" ]]; then
    IFS= LC_ALL=C read -rsN1 -u "$READ_KEY_FD" k 2>/dev/null || { READ_KEY=""; return 1; }
  else
    IFS= LC_ALL=C read -rsN1 k <"$tty_in" 2>/dev/null || { READ_KEY=""; return 1; }
  fi

  if [[ "$k" == $'\e' ]]; then
    local s
    if [[ -n "${READ_KEY_FD:-}" ]]; then
      IFS= LC_ALL=C read -rsN2 -t 0.08 -u "$READ_KEY_FD" s 2>/dev/null || { READ_KEY="escape"; return 0; }
    else
      IFS= LC_ALL=C read -rsN2 -t 0.08 s <"$tty_in" 2>/dev/null || { READ_KEY="escape"; return 0; }
    fi
    case "$s" in
      '[A') READ_KEY="up" ;;
      '[B') READ_KEY="down" ;;
      *)    READ_KEY="escape" ;;
    esac
    return 0
  fi

  # Space: match U+0020 by pattern and by byte value (some locales/terminals differ)
  if [[ "$k" == ' ' || "$k" == $'\x20' ]]; then
    READ_KEY="space"
    return 0
  fi
  if [[ ${#k} -eq 1 ]]; then
    local o
    o=$(LC_ALL=C printf '%d' "'$k")
    if [[ "$o" == 32 ]]; then
      READ_KEY="space"
      return 0
    fi
  fi

  case "$k" in
    ''|$'\n'|$'\r') READ_KEY="enter" ;;
    q|Q)            READ_KEY="quit" ;;
    x|X|t|T)        READ_KEY="space" ;; # alternate toggles (IME / laptop layouts)
    *)              READ_KEY="other" ;;
  esac
}

# -----------------------------------------------------------------------------
# 6b. TUI RADIO MENU (↑↓ Enter/Space, q = back) — same feel as checklist
#     Set TUI_MENU_TITLE, TUI_MENU_LABELS[], TUI_MENU_VALUES[] (parallel), optional TUI_MENU_HINT.
#     On success: TUI_MENU_INDEX set; on q: return 1.
# -----------------------------------------------------------------------------
tui_radio_menu_pick() {
  local n=${#TUI_MENU_LABELS[@]}
  (( n >= 1 )) || return 1
  local pos=${TUI_MENU_DEFAULT_INDEX:-0}
  (( pos < 0 )) && pos=0
  (( pos >= n )) && pos=$(( n - 1 ))
  local _dup=""
  READ_KEY_FD=""
  if [[ -z "${TTY_DEV:-}" ]] && [[ -t 0 ]]; then
    exec {_dup}<&0
    READ_KEY_FD="$_dup"
  fi

  if [[ -n "${TTY_DEV:-}" ]]; then
    stty -F "$TTY_DEV" -echo -icanon min 1 time 0 2>/dev/null || stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
  else
    stty -echo -icanon min 1 time 0 2>/dev/null || stty -echo -icanon 2>/dev/null
  fi
  printf '\033[?25l' >"${UI_OUT:-/dev/stdout}"
  term_alt_screen_enter

  local done=false choice=-1
  local m=2 rw hint
  hint="${TUI_MENU_HINT:-↑↓ di chuyển  │  Enter hoặc Space chọn  │  q quay lại}"

  while ! $done; do
    term_refresh_size
    clear_screen_full
    rw=$(( TERM_COLS - 2 * m ))
    (( rw < 24 )) && rw=24
    {
      printf '\033[K\n'
      printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  ${TUI_MENU_TITLE}${RST}"
      printf '\033[K%*s%s\n' "$m" '' "${DIM}  (${TERM_COLS}×${TERM_ROWS}) · alternate screen — không lưu menu cũ vào scrollback${RST}"
      printf '\033[K\n'
      local j mk row
      for (( j=0; j<n; j++ )); do
        if (( j == pos )); then
          mk="${FG_GREEN}(●)${RST}"
          row="${BOLD}${TUI_MENU_LABELS[$j]}${RST}"
          printf '\033[K%*s%s\n' "$m" '' "${FG_CYAN}▶${RST} ${mk} ${row}"
        else
          mk="${DIM}(○)${RST}"
          printf '\033[K%*s%s\n' "$m" '' "    ${mk} ${TUI_MENU_LABELS[$j]}"
        fi
      done
      printf '\033[K\n'
      printf '\033[K%*s%s\n' "$m" '' "${DIM}${hint}${RST}"
      printf '\033[K%*s%s\n' "$m" '' "${DIM}[q] quay lại checklist (bước trước)${RST}"
      printf '\033[J'
    } > "${UI_OUT:-/dev/stdout}"

    read_key || true
    case "$READ_KEY" in
      up)    (( pos > 0 )) && (( pos-- )) ;;
      down)  (( pos < n - 1 )) && (( pos++ )) ;;
      space|enter) choice=$pos; done=true ;;
      quit)  choice=-1; done=true ;;
      *)     ;;
    esac
  done

  tui_drain_input "${READ_KEY_FD:-}"
  READ_KEY_FD=""
  if [[ -n "$_dup" ]]; then
    exec {_dup}<&-
  fi
  restore_term
  term_alt_screen_leave
  clear_screen_full
  tui_drain_input ""
  if (( choice < 0 )); then
    BOOTSTRAP_WANTS_INPUT_DRAIN=1
    return 1
  fi
  TUI_MENU_INDEX=$choice
  return 0
}

# -----------------------------------------------------------------------------
# 7. NAVIGATION & TOGGLE
# -----------------------------------------------------------------------------
move_up() {
  local p=$CURSOR_POS
  while (( p > 0 )); do
    (( p-- ))
    is_visible "$p" && is_selectable "$p" && { CURSOR_POS=$p; return 0; }
  done
  return 1
}

move_down() {
  local p=$CURSOR_POS n=${#ITEM_ID[@]} max
  max=$(( n - 1 ))
  # Trang 1 chỉ tới trước nhóm FE_Deps (checklist 2 là màn riêng).
  (( FE_DEPS_START_IDX > 0 && FE_DEPS_START_IDX <= n )) && max=$(( FE_DEPS_START_IDX - 1 ))
  while (( p < max )); do
    (( p++ ))
    is_visible "$p" && is_selectable "$p" && { CURSOR_POS=$p; return 0; }
  done
  return 1
}

init_cursor() {
  local i n=${#ITEM_ID[@]} i1_end
  i1_end=$n
  (( FE_DEPS_START_IDX > 0 && FE_DEPS_START_IDX <= n )) && i1_end=$FE_DEPS_START_IDX
  for (( i=0; i<i1_end; i++ )); do
    is_visible "$i" && is_selectable "$i" && { CURSOR_POS=$i; return; }
  done
}

fix_cursor() {
  local n=${#ITEM_ID[@]} i1_end
  i1_end=$n
  (( FE_DEPS_START_IDX > 0 && FE_DEPS_START_IDX <= n )) && i1_end=$FE_DEPS_START_IDX
  if (( CURSOR_POS >= i1_end )); then
    CURSOR_POS=$i1_end
    move_up || true
  fi
  is_visible "$CURSOR_POS" && is_selectable "$CURSOR_POS" && return
  move_down || move_up || true
}

toggle() {
  # Never combine: local i=$1 t="${ITEM_TYP[$i]}" — $i expands before i is set (uses stray global i).
  local i t
  i=$1
  t="${ITEM_TYP[$i]}"
  if [[ "$t" == "check" ]]; then
    [[ "${ITEM_SEL[$i]}" == "on" ]] && ITEM_SEL[$i]="off" || ITEM_SEL[$i]="on"
  elif [[ "$t" == "radio" ]]; then
    local g="${ITEM_RGR[$i]}" j
    for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
      [[ "${ITEM_RGR[$j]}" == "$g" ]] && ITEM_SEL[$j]="off"
    done
    ITEM_SEL[$i]="on"
  fi
}

# -----------------------------------------------------------------------------
# 8. RENDER — CHECKLIST
# -----------------------------------------------------------------------------
render_checklist() {
  compute_tui_pages
  term_refresh_size
  clear_screen_full
  {
  local cg="" n=${#ITEM_ID[@]} i1_end
  i1_end=$n
  (( FE_DEPS_START_IDX > 0 && FE_DEPS_START_IDX <= n )) && i1_end=$FE_DEPS_START_IDX
  local m=2
  local rw=$(( TERM_COLS - 2 * m ))
  (( rw < 24 )) && rw=24
  local rule_top; rule_top="$(ui_rule_line "$rw")"

  # Header (trang 1: framework / backend / DB / project — không gộp checklist FE deps)
  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}${rule_top}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  CHECKLIST 1 — ${PROJECT_NAME}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}  Trang 1/${TUI_PAGE_TOTAL} · nền tảng & dịch vụ · ${TERM_COLS}×${TERM_ROWS} · alternate screen${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${rule_top}${RST}"
  printf '\033[K\n'

  local i
  for (( i=0; i<i1_end; i++ )); do
    is_visible "$i" || continue

    local g="${ITEM_GRP[$i]}" t="${ITEM_TYP[$i]}"
    local l="${ITEM_LBL[$i]}" s="${ITEM_SEL[$i]}"
    local c="${GRP_CLR[$g]}"

    # Group header on change
    if [[ "$g" != "$cg" ]]; then
      cg="$g"
      printf '\033[K%*s%s\n' "$m" '' "${BOLD}${c}■ ${GRP_LBL[$g]}${RST}"
    fi

    # Sub-header
    if [[ "$t" == "subheader" ]]; then
      local subw=$(( TERM_COLS - 2 * m - 8 ))
      (( subw < 8 )) && subw=8
      local pad=$(( subw - ${#l} ))
      (( pad < 2 )) && pad=2
      printf -v dashes '%*s' "$pad" ''
      dashes="${dashes// /─}"
      printf '\033[K%*s%s\n' "$m" '' "${DIM}    ── ${l} ${dashes}${RST}"
      continue
    fi

    # Marker: radio ●/○, checkbox ✓ / empty box
    local mk
    if [[ "$t" == "radio" ]]; then
      [[ "$s" == "on" ]] && mk="${FG_GREEN}(●)${RST}" || mk="${DIM}(○)${RST}"
    else
      [[ "$s" == "on" ]] && mk="${FG_GREEN}[✓]${RST}" || mk="${DIM}[ ]${RST}"
    fi

    # Line (highlight cursor)
    if (( i == CURSOR_POS )); then
      printf '\033[K%*s%s\n' "$m" '' "${c}▶${RST} ${mk} ${BOLD}${l}${RST}"
    else
      printf '\033[K%*s%s\n' "$m" '' "    ${mk} ${l}"
    fi
  done

  # Footer
  local frule; frule="$(ui_rule_line "$rw")"
  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}Phím:${RST} ${BOLD}↑↓${RST} di chuyển  │  ${BOLD}Space${RST} hoặc ${BOLD}x${RST} đổi lựa chọn  │  ${BOLD}Enter${RST} xong trang 1  │  ${BOLD}q${RST} thoát"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}• Checkbox ${FG_GREEN}[✓]${DIM}: bật/tắt nhiều mục  │  Radio ${FG_GREEN}(●)${DIM}: chỉ một mục trong nhóm${RST}"
  local _hint_next=""
  (( TUI_PAGE_FE > 0 )) && _hint_next+=" → Trang ${TUI_PAGE_FE} (FE)"
  (( TUI_PAGE_NODE > 0 )) && _hint_next+=" → Trang ${TUI_PAGE_NODE} (Node BE)"
  (( TUI_PAGE_PY > 0 )) && _hint_next+=" → Trang ${TUI_PAGE_PY} (Python BE)"
  [[ -z "$_hint_next" ]] && _hint_next=" → (không có trang phụ thư viện)"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}Sau Enter:${_hint_next} — gõ ${BOLD}b${DIM} rồi Enter ở bước nhập để quay lại trang 1 (tên + checklist).${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[J'          # clear rest of screen
  } > "${UI_OUT:-/dev/stdout}"
}

# -----------------------------------------------------------------------------
# 9. RENDER — SUMMARY
# -----------------------------------------------------------------------------
render_summary() {
  term_refresh_size
  clear_screen_full
  {
  local m=2 rw=$(( TERM_COLS - 2 * m ))
  (( rw < 24 )) && rw=24
  local sr; sr="$(ui_rule_line "$rw")"
  printf '\033[K\n'
  printf '%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}${sr}${RST}"
  printf '%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  XEM LẠI LỰA CHỌN${RST}"
  printf '%*s%s\n' "$m" '' "${DIM}  ${TERM_COLS}×${TERM_ROWS} · alternate screen — chỉ một khung tóm tắt tại một thời điểm${RST}"
  printf '%*s%s\n' "$m" '' "${DIM}${sr}${RST}"
  printf '\n'

  local in=$(( m + 2 ))
  local ds="new"; $USE_EXISTING_DIR && ds="existing"

  # ── FRONTEND ───────────────────────────────────────────────────────────────
  printf '\n%*s%s\n' "$m" '' "${BOLD}${FG_CYAN}FRONTEND${RST}"
  printf '%*s%s %s\n' "$in" '' "Framework:" "$(sel_label fe_fw)"
  printf '%*s%s %s\n' "$in" '' "Node (client):" "$(sel_label node_fe)"
  if is_on fe_nextjs || is_on fe_vite; then
    printf '\n%*s%s\n' "$m" '' "${DIM}  Thư viện (client/)${RST}"
    printf '%*s%s %s\n' "$in" '' "State:" "$(sel_label fe_state)"
    printf '%*s%s %s\n' "$in" '' "Data fetch:" "$(sel_label fe_fetch)"
    is_on fdform_rhf && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} react-hook-form + zod" || printf '%*s%s\n' "$in" '' "${DIM}✗ Form (không cài)${RST}"
    if is_on fe_vite; then
      printf '%*s%s %s\n' "$in" '' "Routing:" "$(sel_label fe_router)"
    fi
    is_on fdstyle_tw && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} Tailwind CSS" || printf '%*s%s\n' "$in" '' "${DIM}✗ Tailwind (không cài)${RST}"
    printf '%*s%s %s\n' "$in" '' "UI library:" "$(sel_label fe_uilib)"
  else
    printf '%*s%s\n' "$in" '' "${DIM}(Skip Frontend — không có client/)${RST}"
  fi

  # ── BACKEND ───────────────────────────────────────────────────────────────
  printf '\n%*s%s\n' "$m" '' "${BOLD}${FG_YELLOW}BACKEND${RST}"
  local be_any=false
  is_on be_express && { printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} Express — ${SERVER_APP}/"; be_any=true; }
  is_on be_fastapi && { printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} FastAPI — ${SERVER_AI}/";  be_any=true; }
  $be_any || printf '%*s%s\n' "$in" '' "${DIM}(không chọn backend)${RST}"
  is_on be_express && printf '%*s%s %s\n' "$in" '' "Node (app-server):" "$(sel_label node_srv)"

  if is_on be_express; then
    printf '\n%*s%s\n' "$m" '' "${DIM}  Thư viện (${SERVER_APP}/)${RST}"
    printf '%*s%s %s\n' "$in" '' "ORM / DB client:" "$(sel_label be_orm)"
    printf '%*s%s %s\n' "$in" '' "Auth:" "$(sel_label be_auth)"
    printf '%*s%s %s\n' "$in" '' "Validation:" "$(sel_label be_val)"
    printf '%*s%s %s\n' "$in" '' "HTTP client:" "$(sel_label be_http)"
    printf '%*s%s %s\n' "$in" '' "Logging:" "$(sel_label be_log)"
    is_on be_pkg_cors   && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} cors"           || printf '%*s%s\n' "$in" '' "${DIM}✗ cors${RST}"
    is_on be_pkg_rl     && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} express-rate-limit" || printf '%*s%s\n' "$in" '' "${DIM}✗ rate-limit${RST}"
    is_on be_pkg_helmet && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} helmet"         || printf '%*s%s\n' "$in" '' "${DIM}✗ helmet${RST}"
    is_on be_pkg_swagger && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} Swagger (swagger-ui-express + swagger-jsdoc)" || printf '%*s%s\n' "$in" '' "${DIM}✗ Swagger${RST}"
    printf '%*s%s %s\n' "$in" '' "Job queue:" "$(sel_label be_queue)"
    printf '%*s%s %s\n' "$in" '' "Email:" "$(sel_label be_mail)"
    is_on be_pkg_supertest && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} supertest" || printf '%*s%s\n' "$in" '' "${DIM}✗ supertest${RST}"
  fi

  if is_on be_fastapi; then
    printf '\n%*s%s\n' "$m" '' "${DIM}  Conda (ai-server)${RST}"
    printf '%*s%s %s\n' "$in" '' "Env:" "${FASTAPI_CONDA_ENV_NAME:-?}"
    printf '%*s%s %s\n' "$in" '' "Python (conda):" "${FASTAPI_CONDA_PYTHON:-?}"
    printf '\n%*s%s\n' "$m" '' "${DIM}  Thư viện (${SERVER_AI}/)${RST}"
    printf '%*s%s %s\n' "$in" '' "ORM / database:" "$(sel_label py_orm)"
    printf '%*s%s %s\n' "$in" '' "Auth:" "$(sel_label py_auth)"
    printf '%*s%s %s\n' "$in" '' "HTTP client:" "$(sel_label py_http)"
    printf '%*s%s %s\n' "$in" '' "Task queue:" "$(sel_label py_queue)"
    printf '%*s%s %s\n' "$in" '' "Logging:" "$(sel_label py_log)"
    printf '%*s%s\n' "$in" '' "${DIM}CORS:${RST} built-in FastAPI/Starlette (không cần gói pip riêng)"
    is_on py_pkg_slowapi && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} slowapi" || printf '%*s%s\n' "$in" '' "${DIM}✗ slowapi${RST}"
    is_on py_pkg_swagger && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} fastapi-offline (Swagger /docs local)" || printf '%*s%s\n' "$in" '' "${DIM}✗ fastapi-offline${RST}"
    printf '%*s%s %s\n' "$in" '' "Email:" "$(sel_label py_mail)"
    is_on py_pkg_pytest && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} pytest + pytest-asyncio (+ httpx TestClient)" || printf '%*s%s\n' "$in" '' "${DIM}✗ pytest stack${RST}"
  fi

  if is_on be_fastapi && is_on rag_enable; then
    printf '\n%*s%s\n' "$m" '' "${DIM}  AI / RAG (FastAPI)${RST}"
    printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} RAG bật"
    printf '%*s%s %s\n' "$in" '' "Vector DB:" "$(sel_label rag_vdb)"
    printf '%*s%s %s\n' "$in" '' "RAG framework:" "$(sel_label rag_fw)"
  fi

  # ── DATABASE ──────────────────────────────────────────────────────────────
  printf '\n%*s%s\n' "$m" '' "${BOLD}${FG_GREEN}DATABASE${RST}"
  local db_any=false
  is_on db_pg     && { printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} PostgreSQL"; db_any=true; }
  is_on db_mongo  && { printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} MongoDB";    db_any=true; }
  is_on db_sqlite && { printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} SQLite";     db_any=true; }
  $db_any || printf '%*s%s\n' "$in" '' "${DIM}(none)${RST}"

  # ── PROJECT ───────────────────────────────────────────────────────────────
  printf '\n%*s%s\n' "$m" '' "${BOLD}${FG_BLUE}PROJECT${RST}"
  printf '%*s%s %s\n' "$in" '' "Tên:" "${FG_CYAN}${PROJECT_NAME}${RST}"
  printf '%*s%s %s\n' "$in" '' "Thư mục:" "${DIM}${PROJECT_DIR} (${ds})${RST}"
  is_on prj_git    && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} Git init"
  is_on prj_cursor && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} .cursor (rules repo)"
  [[ -n "$GIT_REMOTE_URL" ]] && printf '%*s%s\n' "$in" '' "${FG_GREEN}→${RST} git remote (${GIT_REMOTE_PROTO}): ${DIM}${GIT_REMOTE_URL}${RST}"
  if [[ -n "$CURSOR_RULES_GIT_URL" ]]; then
    printf '%*s%s\n' "$in" '' "${FG_GREEN}→${RST} rules (${CURSOR_RULES_PROTO:-?}): ${DIM}${CURSOR_RULES_GIT_URL}${RST}"
  fi
  is_on prj_docker && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} Docker Compose"
  is_on prj_minio  && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} MinIO"
  is_on prj_redis  && printf '%*s%s\n' "$in" '' "${FG_GREEN}✓${RST} Redis"

  printf '\n'
  printf '%*s%s\n' "$m" '' "${DIM}${sr}${RST}"
  printf '%*s%s\n' "$m" '' "${BOLD}Enter${RST} tạo dự án  │  ${BOLD}e${RST}/${BOLD}b${RST} sửa checklist  │  ${BOLD}q${RST} hủy"
  printf '%*s%s\n' "$m" '' "${DIM}${sr}${RST}"
  } > "${UI_OUT:-/dev/stdout}"
}

# -----------------------------------------------------------------------------
# 10. INTERACTION LOOPS
# -----------------------------------------------------------------------------
checklist_loop() {
  local _dup=""
  READ_KEY_FD=""
  # Duplicate stdin onto a dedicated fd: reading from fd 0 directly breaks Space/toggle on some terminals.
  if [[ -z "${TTY_DEV:-}" ]] && [[ -t 0 ]]; then
    exec {_dup}<&0
    READ_KEY_FD="$_dup"
  fi

  # Trang 1: alternate screen — đặt tên dự án trước, rồi checklist (cùng bước, không tách màn welcome).
  term_alt_screen_enter
  clear_screen_full
  if [[ -z "${PROJECT_DIR:-}" ]]; then
    render_prompt_project_name_trang1_header
    prompt_project_name
    clear_screen_full
  fi

  # Raw-ish tty: one byte at a time, no echo (MIN/TIME help Space/arrow reads)
  if [[ -n "${TTY_DEV:-}" ]]; then
    stty -F "$TTY_DEV" -echo -icanon min 1 time 0 2>/dev/null || stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
  else
    stty -echo -icanon min 1 time 0 2>/dev/null || stty -echo -icanon 2>/dev/null
  fi
  printf '\033[?25l' >"${UI_OUT:-/dev/stdout}"

  init_cursor
  while true; do
    if [[ "${BOOTSTRAP_WANTS_INPUT_DRAIN:-}" == 1 ]]; then
      BOOTSTRAP_WANTS_INPUT_DRAIN=0
      tui_drain_input "${READ_KEY_FD:-}"
      tui_drain_input ""
    fi
    render_checklist
    read_key || true
    case "$READ_KEY" in
      up)    move_up   || true ;;
      down)  move_down || true ;;
      space) toggle "$CURSOR_POS"; fix_cursor ;;
      enter) break ;;
      quit)  restore_term; term_alt_screen_leave; READ_KEY_FD=""; if [[ -n "$_dup" ]]; then exec {_dup}<&-; fi; clear_screen_full; printf '\n  %s\n' "${DIM}Đã thoát bootstrap.${RST}"; bootstrap_read_enter "Nhấn Enter để đóng cửa sổ terminal…"; exit 0 ;;
    esac
  done

  restore_term
  READ_KEY_FD=""
  if [[ -n "$_dup" ]]; then
    exec {_dup}<&-
  fi
  term_alt_screen_leave
  clear_screen_full
}

# -----------------------------------------------------------------------------
# 10b. CHECKLIST 2 — FE Dependencies (render only FE_Deps group items)
# -----------------------------------------------------------------------------
FE_DEPS_CURSOR_POS=0

fe_deps_init_cursor() {
  local i fe_end=${#ITEM_ID[@]}
  (( BE_NODE_DEPS_START_IDX > FE_DEPS_START_IDX )) && fe_end=$(( BE_NODE_DEPS_START_IDX ))
  for (( i=FE_DEPS_START_IDX; i<fe_end; i++ )); do
    [[ "${ITEM_GRP[$i]}" == "FE_Deps" ]] || continue
    is_visible "$i" && is_selectable "$i" && { FE_DEPS_CURSOR_POS=$i; return; }
  done
}

fe_deps_move_up() {
  local p=$FE_DEPS_CURSOR_POS
  while (( p > FE_DEPS_START_IDX )); do
    (( p-- ))
    [[ "${ITEM_GRP[$p]}" == "FE_Deps" ]] || continue
    is_visible "$p" && is_selectable "$p" && { FE_DEPS_CURSOR_POS=$p; return 0; }
  done
  return 1
}

fe_deps_move_down() {
  local p=$FE_DEPS_CURSOR_POS fe_end=${#ITEM_ID[@]}
  (( BE_NODE_DEPS_START_IDX > FE_DEPS_START_IDX )) && fe_end=$(( BE_NODE_DEPS_START_IDX ))
  while (( p < fe_end - 1 )); do
    (( p++ ))
    [[ "${ITEM_GRP[$p]}" == "FE_Deps" ]] || continue
    is_visible "$p" && is_selectable "$p" && { FE_DEPS_CURSOR_POS=$p; return 0; }
  done
  return 1
}

fe_deps_fix_cursor() {
  [[ "${ITEM_GRP[$FE_DEPS_CURSOR_POS]}" == "FE_Deps" ]] && is_visible "$FE_DEPS_CURSOR_POS" && is_selectable "$FE_DEPS_CURSOR_POS" && return
  fe_deps_move_down || fe_deps_move_up || true
}

render_fe_deps_checklist() {
  compute_tui_pages
  term_refresh_size
  clear_screen_full
  {
  local cg="" n=${#ITEM_ID[@]} fe_end=$n m=2
  (( BE_NODE_DEPS_START_IDX > FE_DEPS_START_IDX )) && fe_end=$(( BE_NODE_DEPS_START_IDX ))
  local rw=$(( TERM_COLS - 2 * m ))
  (( rw < 24 )) && rw=24
  local rule_top; rule_top="$(ui_rule_line "$rw")"

  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}${rule_top}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  CHECKLIST 2 — FRONTEND DEPENDENCIES — ${PROJECT_NAME}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}  Trang ${TUI_PAGE_FE:-2}/${TUI_PAGE_TOTAL} · thư viện npm cho client · ${TERM_COLS}×${TERM_ROWS} · alternate screen${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${rule_top}${RST}"
  printf '\033[K\n'

  local i
  for (( i=FE_DEPS_START_IDX; i<fe_end; i++ )); do
    [[ "${ITEM_GRP[$i]}" == "FE_Deps" ]] || continue
    is_visible "$i" || continue

    local g="${ITEM_GRP[$i]}" t="${ITEM_TYP[$i]}"
    local l="${ITEM_LBL[$i]}" s="${ITEM_SEL[$i]}"
    local c="${GRP_CLR[$g]}"

    if [[ "$g" != "$cg" ]]; then
      cg="$g"
      printf '\033[K%*s%s\n' "$m" '' "${BOLD}${c}■ ${GRP_LBL[$g]}${RST}"
    fi

    if [[ "$t" == "subheader" ]]; then
      local subw=$(( TERM_COLS - 2 * m - 8 ))
      (( subw < 8 )) && subw=8
      local pad=$(( subw - ${#l} ))
      (( pad < 2 )) && pad=2
      printf -v dashes '%*s' "$pad" ''
      dashes="${dashes// /─}"
      printf '\033[K%*s%s\n' "$m" '' "${DIM}    ── ${l} ${dashes}${RST}"
      continue
    fi

    local mk
    if [[ "$t" == "radio" ]]; then
      [[ "$s" == "on" ]] && mk="${FG_GREEN}(●)${RST}" || mk="${DIM}(○)${RST}"
    else
      [[ "$s" == "on" ]] && mk="${FG_GREEN}[✓]${RST}" || mk="${DIM}[ ]${RST}"
    fi

    if (( i == FE_DEPS_CURSOR_POS )); then
      printf '\033[K%*s%s\n' "$m" '' "${c}▶${RST} ${mk} ${BOLD}${l}${RST}"
    else
      printf '\033[K%*s%s\n' "$m" '' "    ${mk} ${l}"
    fi
  done

  local frule; frule="$(ui_rule_line "$rw")"
  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}Phím:${RST} ${BOLD}↑↓${RST} di chuyển  │  ${BOLD}Space${RST} hoặc ${BOLD}x${RST} đổi lựa chọn  │  ${BOLD}Enter${RST} xong trang ${TUI_PAGE_FE:-2}  │  ${BOLD}q${RST} quay lại trang 1"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[J'
  } > "${UI_OUT:-/dev/stdout}"
}

# Returns 0 = done (Enter), 1 = back (q)
fe_deps_checklist_loop() {
  local _dup=""
  READ_KEY_FD=""
  if [[ -z "${TTY_DEV:-}" ]] && [[ -t 0 ]]; then
    exec {_dup}<&0
    READ_KEY_FD="$_dup"
  fi

  fe_deps_init_cursor
  if [[ -n "${TTY_DEV:-}" ]]; then
    stty -F "$TTY_DEV" -echo -icanon min 1 time 0 2>/dev/null || stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
  else
    stty -echo -icanon min 1 time 0 2>/dev/null || stty -echo -icanon 2>/dev/null
  fi
  printf '\033[?25l' >"${UI_OUT:-/dev/stdout}"
  term_alt_screen_enter

  local rc=0
  while true; do
    render_fe_deps_checklist
    read_key || true
    case "$READ_KEY" in
      up)    fe_deps_move_up   || true ;;
      down)  fe_deps_move_down || true ;;
      space) toggle "$FE_DEPS_CURSOR_POS"; fe_deps_fix_cursor ;;
      enter) rc=0; break ;;
      quit)  rc=1; break ;;
    esac
  done

  tui_drain_input "${READ_KEY_FD:-}"
  restore_term
  READ_KEY_FD=""
  if [[ -n "$_dup" ]]; then
    exec {_dup}<&-
  fi
  term_alt_screen_leave
  clear_screen_full
  tui_drain_input ""
  (( rc == 1 )) && BOOTSTRAP_WANTS_INPUT_DRAIN=1
  return $rc
}

# -----------------------------------------------------------------------------
# 10c. CHECKLIST 3 — Express / Node backend dependencies (BE_Node_Deps)
# -----------------------------------------------------------------------------
BE_NODE_DEPS_CURSOR_POS=0

be_node_deps_init_cursor() {
  local i py0=${#ITEM_ID[@]}
  (( BE_PY_DEPS_START_IDX > BE_NODE_DEPS_START_IDX )) && py0=$(( BE_PY_DEPS_START_IDX ))
  for (( i=BE_NODE_DEPS_START_IDX; i<py0; i++ )); do
    [[ "${ITEM_GRP[$i]}" == "BE_Node_Deps" ]] || continue
    is_visible "$i" && is_selectable "$i" && { BE_NODE_DEPS_CURSOR_POS=$i; return; }
  done
}

be_node_deps_move_up() {
  local p=$BE_NODE_DEPS_CURSOR_POS
  while (( p > BE_NODE_DEPS_START_IDX )); do
    (( p-- ))
    [[ "${ITEM_GRP[$p]}" == "BE_Node_Deps" ]] || continue
    is_visible "$p" && is_selectable "$p" && { BE_NODE_DEPS_CURSOR_POS=$p; return 0; }
  done
  return 1
}

be_node_deps_move_down() {
  local p=$BE_NODE_DEPS_CURSOR_POS py0=${#ITEM_ID[@]}
  (( BE_PY_DEPS_START_IDX > BE_NODE_DEPS_START_IDX )) && py0=$(( BE_PY_DEPS_START_IDX ))
  while (( p < py0 - 1 )); do
    (( p++ ))
    [[ "${ITEM_GRP[$p]}" == "BE_Node_Deps" ]] || continue
    is_visible "$p" && is_selectable "$p" && { BE_NODE_DEPS_CURSOR_POS=$p; return 0; }
  done
  return 1
}

be_node_deps_fix_cursor() {
  [[ "${ITEM_GRP[$BE_NODE_DEPS_CURSOR_POS]}" == "BE_Node_Deps" ]] && is_visible "$BE_NODE_DEPS_CURSOR_POS" && is_selectable "$BE_NODE_DEPS_CURSOR_POS" && return
  be_node_deps_move_down || be_node_deps_move_up || true
}

render_be_node_deps_checklist() {
  compute_tui_pages
  term_refresh_size
  clear_screen_full
  {
  local cg="" n=${#ITEM_ID[@]} py0=$n m=2
  (( BE_PY_DEPS_START_IDX > BE_NODE_DEPS_START_IDX )) && py0=$(( BE_PY_DEPS_START_IDX ))
  local rw=$(( TERM_COLS - 2 * m ))
  (( rw < 24 )) && rw=24
  local rule_top; rule_top="$(ui_rule_line "$rw")"

  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}${rule_top}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  CHECKLIST 3 — NODE.JS BACKEND DEPENDENCIES — ${PROJECT_NAME}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}  Trang ${TUI_PAGE_NODE:-3}/${TUI_PAGE_TOTAL} · ${SERVER_APP}/ · ${TERM_COLS}×${TERM_ROWS} · alternate screen${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${rule_top}${RST}"
  printf '\033[K\n'

  local i
  for (( i=BE_NODE_DEPS_START_IDX; i<py0; i++ )); do
    [[ "${ITEM_GRP[$i]}" == "BE_Node_Deps" ]] || continue
    is_visible "$i" || continue

    local g="${ITEM_GRP[$i]}" t="${ITEM_TYP[$i]}"
    local l="${ITEM_LBL[$i]}" s="${ITEM_SEL[$i]}"
    local c="${GRP_CLR[$g]}"

    if [[ "$g" != "$cg" ]]; then
      cg="$g"
      printf '\033[K%*s%s\n' "$m" '' "${BOLD}${c}■ ${GRP_LBL[$g]}${RST}"
    fi

    if [[ "$t" == "subheader" ]]; then
      local subw=$(( TERM_COLS - 2 * m - 8 ))
      (( subw < 8 )) && subw=8
      local pad=$(( subw - ${#l} ))
      (( pad < 2 )) && pad=2
      printf -v dashes '%*s' "$pad" ''
      dashes="${dashes// /─}"
      printf '\033[K%*s%s\n' "$m" '' "${DIM}    ── ${l} ${dashes}${RST}"
      continue
    fi

    local mk
    if [[ "$t" == "radio" ]]; then
      [[ "$s" == "on" ]] && mk="${FG_GREEN}(●)${RST}" || mk="${DIM}(○)${RST}"
    else
      [[ "$s" == "on" ]] && mk="${FG_GREEN}[✓]${RST}" || mk="${DIM}[ ]${RST}"
    fi

    if (( i == BE_NODE_DEPS_CURSOR_POS )); then
      printf '\033[K%*s%s\n' "$m" '' "${c}▶${RST} ${mk} ${BOLD}${l}${RST}"
    else
      printf '\033[K%*s%s\n' "$m" '' "    ${mk} ${l}"
    fi
  done

  local frule; frule="$(ui_rule_line "$rw")"
  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}Phím:${RST} ${BOLD}↑↓${RST} di chuyển  │  ${BOLD}Space${RST} hoặc ${BOLD}x${RST} đổi lựa chọn  │  ${BOLD}Enter${RST} xong trang ${TUI_PAGE_NODE:-3}  │  ${BOLD}q${RST} quay lại trang 1"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[J'
  } > "${UI_OUT:-/dev/stdout}"
}

# Returns 0 = done (Enter), 1 = back (q)
be_node_deps_checklist_loop() {
  local _dup=""
  READ_KEY_FD=""
  if [[ -z "${TTY_DEV:-}" ]] && [[ -t 0 ]]; then
    exec {_dup}<&0
    READ_KEY_FD="$_dup"
  fi

  be_node_deps_init_cursor
  if [[ -n "${TTY_DEV:-}" ]]; then
    stty -F "$TTY_DEV" -echo -icanon min 1 time 0 2>/dev/null || stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
  else
    stty -echo -icanon min 1 time 0 2>/dev/null || stty -echo -icanon 2>/dev/null
  fi
  printf '\033[?25l' >"${UI_OUT:-/dev/stdout}"
  term_alt_screen_enter

  local rc=0
  while true; do
    render_be_node_deps_checklist
    read_key || true
    case "$READ_KEY" in
      up)    be_node_deps_move_up   || true ;;
      down)  be_node_deps_move_down || true ;;
      space) toggle "$BE_NODE_DEPS_CURSOR_POS"; be_node_deps_fix_cursor ;;
      enter) rc=0; break ;;
      quit)  rc=1; break ;;
    esac
  done

  tui_drain_input "${READ_KEY_FD:-}"
  restore_term
  READ_KEY_FD=""
  if [[ -n "$_dup" ]]; then
    exec {_dup}<&-
  fi
  term_alt_screen_leave
  clear_screen_full
  tui_drain_input ""
  (( rc == 1 )) && BOOTSTRAP_WANTS_INPUT_DRAIN=1
  return $rc
}

# -----------------------------------------------------------------------------
# 10d. CHECKLIST 4 — FastAPI / Python backend dependencies (BE_Py_Deps)
# -----------------------------------------------------------------------------
BE_PY_DEPS_CURSOR_POS=0

be_py_deps_init_cursor() {
  local i n=${#ITEM_ID[@]}
  for (( i=BE_PY_DEPS_START_IDX; i<n; i++ )); do
    [[ "${ITEM_GRP[$i]}" == "BE_Py_Deps" ]] || continue
    is_visible "$i" && is_selectable "$i" && { BE_PY_DEPS_CURSOR_POS=$i; return; }
  done
}

be_py_deps_move_up() {
  local p=$BE_PY_DEPS_CURSOR_POS
  while (( p > BE_PY_DEPS_START_IDX )); do
    (( p-- ))
    [[ "${ITEM_GRP[$p]}" == "BE_Py_Deps" ]] || continue
    is_visible "$p" && is_selectable "$p" && { BE_PY_DEPS_CURSOR_POS=$p; return 0; }
  done
  return 1
}

be_py_deps_move_down() {
  local p=$BE_PY_DEPS_CURSOR_POS n=${#ITEM_ID[@]}
  while (( p < n - 1 )); do
    (( p++ ))
    [[ "${ITEM_GRP[$p]}" == "BE_Py_Deps" ]] || continue
    is_visible "$p" && is_selectable "$p" && { BE_PY_DEPS_CURSOR_POS=$p; return 0; }
  done
  return 1
}

be_py_deps_fix_cursor() {
  [[ "${ITEM_GRP[$BE_PY_DEPS_CURSOR_POS]}" == "BE_Py_Deps" ]] && is_visible "$BE_PY_DEPS_CURSOR_POS" && is_selectable "$BE_PY_DEPS_CURSOR_POS" && return
  be_py_deps_move_down || be_py_deps_move_up || true
}

render_be_py_deps_checklist() {
  compute_tui_pages
  term_refresh_size
  clear_screen_full
  {
  local cg="" n=${#ITEM_ID[@]} m=2
  local rw=$(( TERM_COLS - 2 * m ))
  (( rw < 24 )) && rw=24
  local rule_top; rule_top="$(ui_rule_line "$rw")"

  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}${rule_top}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  CHECKLIST 4 — PYTHON BACKEND DEPENDENCIES — ${PROJECT_NAME}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}  Trang ${TUI_PAGE_PY:-4}/${TUI_PAGE_TOTAL} · ${SERVER_AI}/ · ${TERM_COLS}×${TERM_ROWS} · alternate screen${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${rule_top}${RST}"
  printf '\033[K\n'

  local i
  for (( i=BE_PY_DEPS_START_IDX; i<n; i++ )); do
    [[ "${ITEM_GRP[$i]}" == "BE_Py_Deps" ]] || continue
    is_visible "$i" || continue

    local g="${ITEM_GRP[$i]}" t="${ITEM_TYP[$i]}"
    local l="${ITEM_LBL[$i]}" s="${ITEM_SEL[$i]}"
    local c="${GRP_CLR[$g]}"

    if [[ "$g" != "$cg" ]]; then
      cg="$g"
      printf '\033[K%*s%s\n' "$m" '' "${BOLD}${c}■ ${GRP_LBL[$g]}${RST}"
    fi

    if [[ "$t" == "subheader" ]]; then
      local subw=$(( TERM_COLS - 2 * m - 8 ))
      (( subw < 8 )) && subw=8
      local pad=$(( subw - ${#l} ))
      (( pad < 2 )) && pad=2
      printf -v dashes '%*s' "$pad" ''
      dashes="${dashes// /─}"
      printf '\033[K%*s%s\n' "$m" '' "${DIM}    ── ${l} ${dashes}${RST}"
      continue
    fi

    local mk
    if [[ "$t" == "radio" ]]; then
      [[ "$s" == "on" ]] && mk="${FG_GREEN}(●)${RST}" || mk="${DIM}(○)${RST}"
    else
      [[ "$s" == "on" ]] && mk="${FG_GREEN}[✓]${RST}" || mk="${DIM}[ ]${RST}"
    fi

    if (( i == BE_PY_DEPS_CURSOR_POS )); then
      printf '\033[K%*s%s\n' "$m" '' "${c}▶${RST} ${mk} ${BOLD}${l}${RST}"
    else
      printf '\033[K%*s%s\n' "$m" '' "    ${mk} ${l}"
    fi
  done

  local frule; frule="$(ui_rule_line "$rw")"
  printf '\033[K\n'
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[K%*s%s\n' "$m" '' "${BOLD}Phím:${RST} ${BOLD}↑↓${RST} di chuyển  │  ${BOLD}Space${RST} hoặc ${BOLD}x${RST} đổi lựa chọn  │  ${BOLD}Enter${RST} xong trang ${TUI_PAGE_PY:-4}  │  ${BOLD}q${RST} quay lại trang 1"
  printf '\033[K%*s%s\n' "$m" '' "${DIM}${frule}${RST}"
  printf '\033[J'
  } > "${UI_OUT:-/dev/stdout}"
}

# Returns 0 = done (Enter), 1 = back (q)
be_py_deps_checklist_loop() {
  local _dup=""
  READ_KEY_FD=""
  if [[ -z "${TTY_DEV:-}" ]] && [[ -t 0 ]]; then
    exec {_dup}<&0
    READ_KEY_FD="$_dup"
  fi

  be_py_deps_init_cursor
  if [[ -n "${TTY_DEV:-}" ]]; then
    stty -F "$TTY_DEV" -echo -icanon min 1 time 0 2>/dev/null || stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
  else
    stty -echo -icanon min 1 time 0 2>/dev/null || stty -echo -icanon 2>/dev/null
  fi
  printf '\033[?25l' >"${UI_OUT:-/dev/stdout}"
  term_alt_screen_enter

  local rc=0
  while true; do
    render_be_py_deps_checklist
    read_key || true
    case "$READ_KEY" in
      up)    be_py_deps_move_up   || true ;;
      down)  be_py_deps_move_down || true ;;
      space) toggle "$BE_PY_DEPS_CURSOR_POS"; be_py_deps_fix_cursor ;;
      enter) rc=0; break ;;
      quit)  rc=1; break ;;
    esac
  done

  tui_drain_input "${READ_KEY_FD:-}"
  restore_term
  READ_KEY_FD=""
  if [[ -n "$_dup" ]]; then
    exec {_dup}<&-
  fi
  term_alt_screen_leave
  clear_screen_full
  tui_drain_input ""
  (( rc == 1 )) && BOOTSTRAP_WANTS_INPUT_DRAIN=1
  return $rc
}

summary_loop() {
  SUMMARY_LOOP_RESULT=""
  if [[ -n "${TTY_DEV:-}" ]]; then
    stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
  else
    stty -echo -icanon 2>/dev/null
  fi
  term_alt_screen_enter
  printf '\033[?25l' >"${UI_OUT:-/dev/stdout}" 2>/dev/null || true
  local tty_in=/dev/stdin
  [[ -n "${TTY_DEV:-}" ]] && tty_in="$TTY_DEV"
  while true; do
    render_summary
    local k; IFS='' read -rsn1 k <"$tty_in" 2>/dev/null
    case "$k" in
      ''|$'\r'|$'\n') SUMMARY_LOOP_RESULT="confirm"; break ;;
      e|E|b|B)        SUMMARY_LOOP_RESULT="edit";    break ;;
      q|Q)            SUMMARY_LOOP_RESULT="quit";    break ;;
    esac
  done
  if [[ -n "${TTY_DEV:-}" && -n "$ORIG_STTY" ]]; then
    stty -F "$TTY_DEV" "$ORIG_STTY" 2>/dev/null
  elif [[ -n "$ORIG_STTY" ]]; then
    stty "$ORIG_STTY" 2>/dev/null
  fi
  printf '\033[?25h' >"${UI_OUT:-/dev/stdout}" 2>/dev/null || printf '\033[?25h'
  term_alt_screen_leave
  clear_screen_full
}

# -----------------------------------------------------------------------------
# 11. USER PROMPTS
# -----------------------------------------------------------------------------
show_welcome() {
  term_refresh_size
  term_alt_screen_enter
  clear_screen_full

  local m=2
  local content_w=64
  (( content_w > TERM_COLS - 2 * m )) && content_w=$(( TERM_COLS - 2 * m ))
  (( content_w < 44 )) && content_w=44
  local mleft=$(( (TERM_COLS - content_w) / 2 ))
  (( mleft < m )) && mleft=$m

  pad() { printf '%*s%s\n' "$mleft" '' "$1"; }

  # Vertical centering (approximate line count for welcome block)
  local est_lines=26
  local vpad=$(( (TERM_ROWS - est_lines) / 2 ))
  (( vpad < 0 )) && vpad=0
  local i inner bar

  {
  for ((i = 0; i < vpad; i++)); do printf '\n'; done

  inner=$content_w
  bar="$(ui_rule_line "$inner")"

  pad "${BOLD}${FG_CYAN}${bar}${RST}"
  pad "${BOLD}${FG_WHITE}  PROJECT BOOTSTRAP${RST}"
  pad "${DIM}  Khởi tạo monorepo / full-stack (tương tác)${RST}"
  pad "${DIM}  Giao diện hướng dẫn nằm trên alternate screen — không để lại “bóng” khi cuộn lên.${RST}"
  pad "${DIM}  Cửa sổ terminal: ${TERM_COLS} cột × ${TERM_ROWS} dòng${RST}"
  pad "${BOLD}${FG_CYAN}${bar}${RST}"
  pad ""
  pad "${BOLD}${FG_WHITE}Hướng dẫn — checklist (2 trang nếu chọn Next.js/Vite)${RST}"
  pad "${DIM}${bar}${RST}"
  pad "  ${BOLD}↑${RST} / ${BOLD}↓${RST}  Di chuyển dòng đang chọn (dòng có ${FG_CYAN}▶${RST} ở đầu)."
  pad "  ${BOLD}Space${RST} hoặc ${BOLD}x${RST}  Đổi trạng thái mục đang chọn (nếu Space không ăn, thử ${BOLD}x${RST}):"
  pad "         ${DIM}•${RST} ${FG_GREEN}[✓] Checkbox${RST}: bật/tắt — chọn ${BOLD}nhiều${RST} mục (VD: Express + FastAPI)."
  pad "         ${DIM}•${RST} ${FG_GREEN}(●) Radio${RST}: chỉ ${BOLD}một${RST} lựa chọn trong cùng nhóm (VD: Next / Vite / Skip)."
  pad "  ${BOLD}Enter${RST}  Bắt đầu trang 1 (đặt tên dự án rồi checklist)."
  pad "  ${BOLD}q${RST}      Thoát chương trình."
  pad ""
  pad "  ${DIM}Sau checklist, ở màn nhập văn bản: gõ ${BOLD}b${DIM} rồi Enter để quay lại trang 1.${RST}"
  pad "${DIM}${bar}${RST}"
  pad ""
  pad "${BOLD}${FG_GREEN}Nhấn Enter để vào trang 1…${RST}"
  } > "${UI_OUT:-/dev/stdout}"

  IFS= read -r _ <"${TTY_DEV:-/dev/stdin}"
  term_alt_screen_leave
  clear_screen_full
  term_refresh_size
}

# Khối đầu trang 1 (cùng alternate screen với checklist 1) — gọi trước prompt_project_name.
render_prompt_project_name_trang1_header() {
  term_refresh_size
  local m=2 uo="${UI_OUT:-/dev/stdout}"
  local rw=$(( TERM_COLS - 2 * m ))
  (( rw < 24 )) && rw=24
  local rl; rl="$(ui_rule_line "$rw")"
  {
    printf '\n'
    printf '%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}${rl}${RST}"
    printf '%*s%s\n' "$m" '' "${BOLD}${FG_WHITE}  TRANG 1 — TÊN DỰ ÁN${RST}"
    printf '%*s%s\n' "$m" '' "${DIM}  Cùng bước trang 1 với checklist phía dưới (sau khi nhập tên).${RST}"
    printf '%*s%s\n' "$m" '' "${DIM}${rl}${RST}"
    printf '\n'
  } >"$uo"
}

prompt_project_name() {
  local uo="${UI_OUT:-/dev/stdout}" rin=/dev/stdin
  if [[ -n "${TTY_DEV:-}" ]] && [[ -r "$TTY_DEV" ]]; then
    rin="$TTY_DEV"
  elif [[ -c /dev/tty ]] && [[ -r /dev/tty ]]; then
    rin=/dev/tty
  fi

  printf '  %s' "${BOLD}Project name${RST} ${DIM}(empty = current dir)${RST}: " >"$uo"
  IFS= read -r PROJECT_NAME <"$rin"

  if [[ -z "$PROJECT_NAME" ]]; then
    PROJECT_NAME="$(basename "$(pwd)")"
    PROJECT_DIR="$(pwd)"
    USE_EXISTING_DIR=true
    printf '  %s\n' "${DIM}Using current directory: ${PROJECT_DIR}${RST}" >"$uo"
  else
    PROJECT_DIR="$(pwd)/$PROJECT_NAME"
    if [[ -d "$PROJECT_DIR" ]]; then
      printf '  %s\n' "${FG_YELLOW}Directory exists: ${PROJECT_DIR}${RST}" >"$uo"
      printf '  %s' "${BOLD}Use existing? [y/N]:${RST} " >"$uo"
      local yn
      IFS= read -r yn <"$rin"
      case "${yn,,}" in
        y|yes) USE_EXISTING_DIR=true ;;
        *)     die "Aborted. Choose a different project name." ;;
      esac
    else
      USE_EXISTING_DIR=false
    fi
  fi
}

# Trim leading/trailing whitespace (bash 4+)
trim_ws() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "$s"
}

# Turn GitHub web URL (incl. /tree/...) or bare owner/repo into a git clone URL.
normalize_git_clone_url() {
  local raw u
  raw="$(trim_ws "$1")"
  [[ -z "$raw" ]] && { printf '%s' ""; return; }
  u="$raw"

  # owner/repo shorthand
  if [[ "$u" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
    printf 'https://github.com/%s.git' "$u"
    return
  fi

  # https://github.com/org/repo or .../tree/branch/path
  if [[ "$u" =~ ^https?://github\.com/([^/]+)/([^/?#]+) ]]; then
    printf 'https://github.com/%s/%s.git' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]%.git}"
    return
  fi

  # git@github.com:org/repo(.git)?
  if [[ "$u" =~ ^git@github\.com:([^/]+)/([^[:space:]]+) ]]; then
    local org="${BASH_REMATCH[1]}" re="${BASH_REMATCH[2]}"
    re="${re%.git}"
    printf 'git@github.com:%s/%s.git' "$org" "$re"
    return
  fi

  # Already looks like a clone URL
  if [[ "$u" == *.git ]] || [[ "$u" == git@* ]] || [[ "$u" == ssh://* ]]; then
    printf '%s' "$u"
    return
  fi

  # https host other than github — append .git if missing
  if [[ "$u" == https://* || "$u" == http://* ]]; then
    [[ "$u" == *.git ]] && printf '%s' "$u" || printf '%s.git' "$u"
    return
  fi

  printf '%s' "$u"
}

# --- GitHub: normalize owner/repo or web URL → SSH clone URL ---
github_to_ssh_url() {
  local u
  u="$(trim_ws "$1")"
  [[ -z "$u" ]] && { printf '%s' ""; return; }
  if [[ "$u" =~ ^git@github\.com: ]]; then
    [[ "$u" == *.git ]] && printf '%s' "$u" || printf '%s.git' "$u"
    return
  fi
  if [[ "$u" =~ ^https?://github\.com/([^/]+)/([^/?#]+) ]]; then
    printf 'git@github.com:%s/%s.git' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]%.git}"
    return
  fi
  if [[ "$u" =~ ^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$ ]]; then
    printf 'git@github.com:%s/%s.git' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
    return
  fi
  printf '%s' "$u"
}

# --- GitHub: normalize → HTTPS clone URL ---
github_to_https_url() {
  local u
  u="$(trim_ws "$1")"
  [[ -z "$u" ]] && { printf '%s' ""; return; }
  if [[ "$u" =~ ^https?://github\.com/ ]]; then
    [[ "$u" == *.git ]] && printf '%s' "$u" || printf '%s.git' "$u"
    return
  fi
  if [[ "$u" =~ ^git@github\.com:([^/]+)/([^[:space:]]+) ]]; then
    printf 'https://github.com/%s/%s.git' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]%.git}"
    return
  fi
  if [[ "$u" =~ ^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$ ]]; then
    printf 'https://github.com/%s/%s.git' "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}"
    return
  fi
  if [[ "$u" == https://* || "$u" == http://* ]]; then
    [[ "$u" == *.git ]] && printf '%s' "$u" || printf '%s.git' "$u"
    return
  fi
  printf '%s' "$u"
}

# Apply user's protocol choice to pasted remote (GitHub-aware; other hosts kept as-is).
normalize_origin_url_by_proto() {
  local raw="$1" kind="$2"
  raw="$(trim_ws "$raw")"
  [[ -z "$raw" ]] && { printf '%s' ""; return; }
  case "$kind" in
    ssh)
      if [[ "$raw" == git@* ]] || [[ "$raw" == ssh://* ]]; then printf '%s' "$raw"; return; fi
      local s; s="$(github_to_ssh_url "$raw")"
      [[ -n "$s" ]] && printf '%s' "$s" || printf '%s' "$raw"
      ;;
    https)
      if [[ "$raw" == https://* || "$raw" == http://* ]]; then printf '%s' "$(github_to_https_url "$raw")"; return; fi
      local h; h="$(github_to_https_url "$raw")"
      [[ -n "$h" ]] && printf '%s' "$h" || printf '%s' "$raw"
      ;;
    *)
      printf '%s' "$raw"
      ;;
  esac
}

# Read one line after caller printed the prompt; b / B / back alone → return 1 (back to checklist).
read_line_or_back() {
  local var_name="$1"
  local line
  read -r line
  line="$(trim_ws "$line")"
  case "${line,,}" in
    b|back) return 1 ;;
  esac
  printf -v "$var_name" '%s' "$line"
  return 0
}

# Load nvm into this shell so command -v node / pnpm match your interactive PATH.
bootstrap_try_load_nvm() {
  local nvm_sh=""
  if [[ -n "${NVM_DIR:-}" && -s "${NVM_DIR}/nvm.sh" ]]; then
    nvm_sh="${NVM_DIR}/nvm.sh"
  elif [[ -s "${HOME}/.nvm/nvm.sh" ]]; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    nvm_sh="${NVM_DIR}/nvm.sh"
  elif [[ -s "/opt/homebrew/opt/nvm/nvm.sh" ]]; then
    export NVM_DIR="${NVM_DIR:-/opt/homebrew/opt/nvm}"
    nvm_sh="${NVM_DIR}/nvm.sh"
  elif [[ -s "/usr/local/opt/nvm/nvm.sh" ]]; then
    export NVM_DIR="${NVM_DIR:-/usr/local/opt/nvm}"
    nvm_sh="${NVM_DIR}/nvm.sh"
  fi
  [[ -z "$nvm_sh" ]] && return 1
  # shellcheck disable=SC1090
  . "$nvm_sh"
  if declare -F nvm &>/dev/null; then
    nvm use default &>/dev/null || nvm use node &>/dev/null || nvm use --lts &>/dev/null || true
  fi
  hash -r 2>/dev/null || true
  return 0
}

# Load conda into PATH via conda.sh when Miniconda/Anaconda exists but shell is non-login (Cursor, CI).
bootstrap_try_load_conda() {
  command -v conda &>/dev/null && return 0
  local conda_sh=""
  if [[ -n "${CONDA_EXE:-}" ]]; then
    local root
    root="$(dirname "$(dirname "$CONDA_EXE")")"
    if [[ -s "${root}/etc/profile.d/conda.sh" ]]; then
      conda_sh="${root}/etc/profile.d/conda.sh"
    fi
  fi
  if [[ -z "$conda_sh" ]]; then
    local d
    for d in \
      "${HOME}/miniconda3/etc/profile.d/conda.sh" \
      "${HOME}/anaconda3/etc/profile.d/conda.sh" \
      "${HOME}/Miniconda3/etc/profile.d/conda.sh" \
      "${HOME}/miniforge3/etc/profile.d/conda.sh" \
      "${HOME}/mambaforge/etc/profile.d/conda.sh" \
      "/opt/homebrew/Caskroom/miniconda/base/etc/profile.d/conda.sh" \
      "/opt/homebrew/miniconda3/etc/profile.d/conda.sh" \
      "/usr/local/miniconda3/etc/profile.d/conda.sh" \
      "/opt/conda/etc/profile.d/conda.sh"; do
      [[ -s "$d" ]] && { conda_sh="$d"; break; }
    done
  fi
  [[ -z "$conda_sh" ]] && return 1
  # shellcheck disable=SC1090
  . "$conda_sh"
  hash -r 2>/dev/null || true
  command -v conda &>/dev/null
}

prompt_git_remote() {
  is_on prj_git || { GIT_REMOTE_URL=""; GIT_REMOTE_PROTO=""; return 0; }
  TUI_MENU_TITLE="Git remote — cách lưu origin"
  TUI_MENU_LABELS=(
    "SSH — ví dụ git@github.com:org/repo.git"
    "HTTPS — ví dụ https://github.com/org/repo.git"
    "Giữ nguyên — dán URL đúng như nhập (không đổi)"
  )
  TUI_MENU_VALUES=(ssh https as_is)
  TUI_MENU_HINT="GitHub owner/repo hoặc URL web sẽ được chuẩn hóa theo lựa chọn (trừ “Giữ nguyên”)."
  TUI_MENU_DEFAULT_INDEX=2
  if ! tui_radio_menu_pick; then
    TUI_MENU_DEFAULT_INDEX=0
    return 1
  fi
  TUI_MENU_DEFAULT_INDEX=0
  GIT_REMOTE_PROTO="${TUI_MENU_VALUES[$TUI_MENU_INDEX]}"

  printf '\n'
  printf '  %s\n' "${BOLD}${FG_BLUE}Git remote (optional)${RST}"
  printf '  %s\n' "${DIM}Đã chọn: ${BOLD}${GIT_REMOTE_PROTO}${RST}${DIM}. Dán remote (HTTPS, SSH, hoặc org/repo). Để trống = bỏ qua.${RST}"
  printf '  %s\n' "${DIM}[b] hoặc back + Enter — quay lại checklist${RST}"
  printf '  %s' "${BOLD}git remote origin:${RST} "
  local tmp
  if ! read_line_or_back tmp; then
    return 1
  fi
  if [[ -z "$tmp" ]]; then
    GIT_REMOTE_URL=""
    GIT_REMOTE_PROTO=""
  else
    GIT_REMOTE_URL="$(normalize_origin_url_by_proto "$tmp" "$GIT_REMOTE_PROTO")"
  fi
}

prompt_cursor_rules_repo() {
  is_on prj_cursor || { CURSOR_RULES_GIT_URL=""; CURSOR_RULES_PROTO=""; return 0; }
  TUI_MENU_TITLE=".cursor rules — giao thức clone (GitHub)"
  TUI_MENU_LABELS=(
    "SSH — clone qua git@github.com:…"
    "HTTPS — clone qua https://github.com/…"
    "Giữ nguyên — URL / owner/repo không sửa"
  )
  TUI_MENU_VALUES=(ssh https as_is)
  TUI_MENU_HINT="Sau đó dán URL repo chứa thư mục rules/ (hoặc owner/repo). Để trống = chỉ tạo thư mục rỗng."
  TUI_MENU_DEFAULT_INDEX=2
  if ! tui_radio_menu_pick; then
    TUI_MENU_DEFAULT_INDEX=0
    return 1
  fi
  TUI_MENU_DEFAULT_INDEX=0
  CURSOR_RULES_PROTO="${TUI_MENU_VALUES[$TUI_MENU_INDEX]}"

  printf '\n'
  printf '  %s\n' "${BOLD}${FG_BLUE}.cursor rules (clone tùy chọn)${RST}"
  printf '  %s\n' "${DIM}Đã chọn: ${BOLD}${CURSOR_RULES_PROTO}${RST}${DIM}. Dán URL GitHub hoặc owner/repo. Để trống = .cursor rỗng.${RST}"
  printf '  %s\n' "${DIM}[b] hoặc back + Enter — quay lại checklist${RST}"
  printf '  %s' "${BOLD}Rules repo URL:${RST} "
  local tmp
  if ! read_line_or_back tmp; then
    return 1
  fi
  if [[ -z "$tmp" ]]; then
    CURSOR_RULES_GIT_URL=""
    CURSOR_RULES_PROTO=""
  else
    CURSOR_RULES_GIT_URL="$(normalize_origin_url_by_proto "$tmp" "$CURSOR_RULES_PROTO")"
  fi
}

# Gợi tên conda env từ PROJECT_NAME (chỉ a-z, 0-9, _, -).
conda_suggest_env_name() {
  local base="${PROJECT_NAME:-ai}"
  base="${base,,}"
  base="${base// /-}"
  base="${base//[^a-z0-9_-]/-}"
  while [[ "$base" == *--* ]]; do base="${base//--/-}"; done
  base="${base#-}"
  base="${base%-}"
  [[ -z "$base" ]] && base="ai"
  printf '%s' "${base}-ai"
}

# Nhập tên conda env + phiên bản Python (chỉ khi bật FastAPI). Trả về 1 = quay checklist.
prompt_fastapi_conda() {
  is_on be_fastapi || { FASTAPI_CONDA_ENV_NAME=""; FASTAPI_CONDA_PYTHON=""; return 0; }

  local def_name def_py
  def_name="$(conda_suggest_env_name)"
  def_py="3.12"

  printf '\n'
  printf '  %s\n' "${BOLD}${FG_MAGENTA}FastAPI — conda (ai-server)${RST}"
  printf '  %s\n' "${DIM}Trước khi tạo \`${SERVER_AI}/\`, script sẽ \`conda create\` (nếu env chưa có) rồi \`pip install -r requirements.txt\` trong env đó.${RST}"
  printf '  %s\n' "${DIM}[b] hoặc back + Enter — quay lại checklist${RST}"
  printf '  %s' "${BOLD}Tên conda env${RST} ${DIM}[Enter = ${def_name}]${RST}: "
  local name_in py_in
  if ! read_line_or_back name_in; then
    return 1
  fi
  if [[ -z "$name_in" ]]; then
    FASTAPI_CONDA_ENV_NAME="$def_name"
  else
    FASTAPI_CONDA_ENV_NAME="$name_in"
  fi
  FASTAPI_CONDA_ENV_NAME="${FASTAPI_CONDA_ENV_NAME,,}"
  FASTAPI_CONDA_ENV_NAME="${FASTAPI_CONDA_ENV_NAME// /-}"
  if [[ ! "$FASTAPI_CONDA_ENV_NAME" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]]; then
    printf '  %s\n' "${FG_RED}ERROR:${RST} Tên conda env không hợp lệ (chữ, số, ., _, -; bắt đầu bằng chữ hoặc số)."
    return 1
  fi

  printf '  %s' "${BOLD}Phiên bản Python cho conda${RST} ${DIM}[Enter = ${def_py}, ví dụ 3.11]${RST}: "
  if ! read_line_or_back py_in; then
    return 1
  fi
  if [[ -z "$py_in" ]]; then
    FASTAPI_CONDA_PYTHON="$def_py"
  else
    FASTAPI_CONDA_PYTHON="$py_in"
  fi
  if [[ ! "$FASTAPI_CONDA_PYTHON" =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]]; then
    printf '  %s\n' "${FG_RED}ERROR:${RST} Phiên bản Python cần dạng major.minor (ví dụ 3.12 hoặc 3.11.9)."
    return 1
  fi

  printf '  %s\n' "${DIM}→ conda env: ${BOLD}${FASTAPI_CONDA_ENV_NAME}${RST}${DIM}  │  python=${BOLD}${FASTAPI_CONDA_PYTHON}${RST}"
  return 0
}

check_reqs() {
  local miss=()
  local needs_git=false
  is_on prj_git && needs_git=true
  if is_on prj_cursor && [[ -n "$(trim_ws "${CURSOR_RULES_GIT_URL:-}")" ]]; then
    needs_git=true
  fi
  if $needs_git; then
    command -v git &>/dev/null || miss+=("git")
  fi

  local need_node=false
  is_on fe_nextjs && need_node=true
  is_on fe_vite && need_node=true
  is_on be_express && need_node=true
  if $need_node; then
    command -v node &>/dev/null || { bootstrap_try_load_nvm || true; }
    command -v node &>/dev/null || miss+=("node (cài Node hoặc: nvm + default / nvm use)")
    if ! command -v pnpm &>/dev/null && command -v corepack &>/dev/null; then
      corepack enable &>/dev/null || true
    fi
    command -v pnpm &>/dev/null || miss+=("pnpm (npm i -g pnpm hoặc corepack enable)")
  fi

  if is_on be_fastapi; then
    command -v conda &>/dev/null || { bootstrap_try_load_conda || true; }
    command -v conda &>/dev/null || miss+=("conda (Miniconda/Anaconda — bắt buộc khi chọn FastAPI; thử \`source ~/miniconda3/etc/profile.d/conda.sh\` rồi chạy lại)")
  fi

  if (( ${#miss[@]} > 0 )); then
    printf '\n'
    printf '  %s\n' "${FG_RED}${BOLD}Missing required tools:${RST}"
    for t in "${miss[@]}"; do printf '    %s\n' "${FG_RED}✗${RST} $t"; done
    printf '\n  %s\n' "${DIM}Gợi ý: script không phải shell đăng nhập — nvm: đã thử load ~/.nvm/nvm.sh; node: chạy \`nvm use\` default trước khi bootstrap nếu vẫn báo thiếu. conda: đã thử source conda.sh (Miniforge/Miniconda thường ở ~/…/etc/profile.d/conda.sh); hoặc chạy bootstrap trong terminal đã \`conda init\`.${RST}"
    printf '\n  %s' "Press any key to go back to checklist..."
    if [[ -n "${TTY_DEV:-}" ]]; then
      stty -F "$TTY_DEV" -echo -icanon min 1 time 0 2>/dev/null || stty -F "$TTY_DEV" -echo -icanon 2>/dev/null
      IFS= read -rsn1 <"$TTY_DEV" 2>/dev/null || read -rsn1
      stty -F "$TTY_DEV" "$ORIG_STTY" 2>/dev/null || true
    else
      stty -echo -icanon 2>/dev/null
      read -rsn1
      stty "$ORIG_STTY" 2>/dev/null
    fi
    return 1
  fi
  return 0
}

# =============================================================================
# 12. SCAFFOLD FUNCTIONS
# =============================================================================

# Map checklist id → .nvmrc line (v18, v20, … or output of node -v)
nvmrc_line_from_node_id() {
  case "$1" in
    *_cur|fe_n_cur|srv_n_cur) node -v ;;
    *_18|fe_n_18|srv_n_18)    echo v18 ;;
    *_20|fe_n_20|srv_n_20)    echo v20 ;;
    *_22|fe_n_22|srv_n_22)    echo v22 ;;
    *_24|fe_n_24|srv_n_24)    echo v24 ;;
    *)                        node -v ;;
  esac
}

write_client_nvmrc() {
  local nv
  nv="$(nvmrc_line_from_node_id "$(sel_id node_fe)")"
  echo "$nv" > .nvmrc
  step "Created client/.nvmrc ($nv) — run nvm use in client/"
}

write_app_server_nvmrc() {
  local nv
  nv="$(nvmrc_line_from_node_id "$(sel_id node_srv)")"
  echo "$nv" > .nvmrc
  step "Created ${SERVER_APP}/.nvmrc ($nv) — run nvm use in ${SERVER_APP}/"
}

# ── Workspace root files ─────────────────────────────────────────────────────
scaffold_workspace() {
  [[ "$PWD" == "$PROJECT_DIR" ]] || die "scaffold_workspace: cwd ($PWD) != PROJECT_DIR ($PROJECT_DIR)"

  # No root .nvmrc — client/ and server/app-server/ each have their own Node version + pnpm lockfile.

  # .gitignore
  cat > .gitignore <<'GITIGNORE'
node_modules
dist
build
.env
.env.*
!.env.example
.DS_Store
coverage
.pytest_cache
__pycache__
.venv
*.pyc
local.db
GITIGNORE
  step "Created .gitignore"

  # No pnpm-workspace — each Node package owns its own pnpm-lock.yaml (install inside client/ and server/app-server/).

  # Root package.json — convenience only (no workspace); use pnpm --dir per package
  local has_fe=false has_node_be=false
  if is_on fe_nextjs || is_on fe_vite; then has_fe=true; fi
  if is_on be_express; then has_node_be=true; fi

  if $has_fe || $has_node_be; then
    local pnpm_ver
    pnpm_ver="$(pnpm --version 2>/dev/null || echo '9.15.4')"

    local scripts=()
    if $has_fe; then
      scripts+=('    "dev:client": "pnpm --dir client dev"')
      scripts+=('    "build:client": "pnpm --dir client build"')
    fi
    if $has_node_be; then
      scripts+=("    \"dev:app-server\": \"pnpm --dir ${SERVER_APP} dev\"")
      scripts+=("    \"build:app-server\": \"pnpm --dir ${SERVER_APP} build\"")
    fi

    {
      echo '{'
      echo "  \"name\": \"${PROJECT_NAME}\","
      echo '  "private": true,'
      echo "  \"packageManager\": \"pnpm@${pnpm_ver}\","
      echo '  "scripts": {'
      local i
      for (( i=0; i<${#scripts[@]}; i++ )); do
        if (( i < ${#scripts[@]} - 1 )); then
          echo "${scripts[$i]},"
        else
          echo "${scripts[$i]}"
        fi
      done
      echo '  }'
      echo '}'
    } > package.json
    step "Created root package.json (packageManager: pnpm@${pnpm_ver})"
  fi

  # README.md
  {
    echo "# ${PROJECT_NAME}"
    echo ""
    echo "Generated by \`${SCRIPT_NAME}\`."
    echo ""
    echo "## Packages"
    is_on fe_nextjs  && echo "- \`client/\` — Next.js (App Router)"
    is_on fe_vite    && echo "- \`client/\` — React + Vite (SPA)"
    is_on be_express && echo "- \`${SERVER_APP}/\` — Express (Node.js)"
    is_on be_fastapi && echo "- \`${SERVER_AI}/\` — FastAPI (Python)"
    echo ""
    echo "## Layout vs Cursor rules"
    echo "All frontend code and FE config live under \`client/\` only (no \`src/\` or Tailwind at repo root). Scaffolds follow: \`fe--frontend-structure\` (client), \`be--nodejs-structure\` (\`${SERVER_APP}/\`), \`backend-fastapi-structure\` (\`${SERVER_AI}/\`). See \`README.structure.md\` under each backend package."
    echo ""
    echo "## Node + pnpm (per package)"
    echo "- \`client/.nvmrc\` and \`${SERVER_APP}/.nvmrc\` can differ — run \`nvm use\` inside each folder before \`pnpm install\`."
    echo "- No monorepo workspace: each package has its own \`pnpm-lock.yaml\`."
    echo ""
  } > README.md
  step "Created README.md"
}

# ── §2 Shared dirs + i18n/services/utils (fe--frontend-structure — both stacks)
apply_fe_shared_directories() {
  mkdir -p src/components/ui src/components/usable
  mkdir -p src/layouts src/hooks src/services src/utils src/styles src/types
  mkdir -p src/i18n/locales/{en,vi}
  mkdir -p src/lib

  touch src/components/ui/.gitkeep
  touch src/components/usable/.gitkeep
  touch src/layouts/.gitkeep
  touch src/hooks/.gitkeep
  touch src/types/.gitkeep
  touch src/lib/.gitkeep

  cat > src/i18n/index.ts <<'FEI18N'
/**
 * i18n bootstrap — extend with next-intl / i18next per fe--i18n-and-SEO-frontend.mdc.
 * Translation files: src/i18n/locales/<locale>/common.json
 */
export const defaultLocale = 'en' as const;
export const supportedLocales = ['en', 'vi'] as const;
FEI18N

  cat > src/i18n/locales/en/common.json <<'FEEN'
{
  "app": {
    "title": "App"
  }
}
FEEN

  cat > src/i18n/locales/vi/common.json <<'FEVI'
{
  "app": {
    "title": "Ứng dụng"
  }
}
FEVI

  cat > src/services/httpClient.ts <<'FEHTTP'
/** Shared HTTP helpers — feature-specific calls go in src/features/<name>/services/. */

export async function httpGet<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, method: 'GET' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}
FEHTTP

  cat > src/utils/cn.ts <<'FECN'
/** Class name helper for Tailwind (extend with clsx + tailwind-merge if you add them). */
export type ClassValue = string | undefined | null | false;

export function cn(...inputs: ClassValue[]): string {
  return inputs.filter(Boolean).join(' ');
}
FECN
}

# ── Client: fe--frontend-structure.mdc + Next.js App Router layout (docs)
# Apply fe--frontend-structure layout. Caller MUST run with cwd = client/ (not repo root).
apply_client_structure_rules() {
  local stack="$1" # next | vite
  [[ -f package.json ]] || die "apply_client_structure_rules: expected cwd inside client/ (no package.json in $PWD)"
  [[ "$(basename "$PWD")" == "client" ]] || die "FE chỉ được scaffold trong thư mục client/ (đang ở: $PWD)"
  step "Client layout (fe--frontend-structure.mdc)"

  # ── §1 Feature-based: mandatory folders + public API (index.ts)
  mkdir -p src/features/home/{components,hooks,services,store,types,views}

  cat > src/features/home/views/HomeView.tsx <<'FEVIEW'
export function HomeView() {
  return (
    <main style={{ padding: 24 }}>
      <h1>Home</h1>
      <p>Feature module — domain code lives under src/features/home/ (see fe--frontend-structure.mdc).</p>
    </main>
  );
}
FEVIEW

  cat > src/features/home/index.ts <<'FEHOMEIDX'
/** Public API — import only from this file outside the feature. */
export { HomeView } from './views/HomeView';
FEHOMEIDX

  touch src/features/home/components/.gitkeep
  touch src/features/home/hooks/.gitkeep
  touch src/features/home/services/.gitkeep
  touch src/features/home/store/.gitkeep
  touch src/features/home/types/.gitkeep

  mkdir -p src/router
  cat > src/router/paths.ts <<'FEPATHS'
/** Path constants — use these instead of hard-coded URLs (fe--frontend-structure.mdc). */
export const paths = {
  home: '/',
} as const;
FEPATHS

  apply_fe_shared_directories

  if [[ "$stack" == "vite" ]]; then
    mkdir -p src/pages

    # router/index.tsx — AppRouter (Vite + react-router)
    cat > src/router/index.tsx <<'FEROUTER'
import { BrowserRouter, Route, Routes } from 'react-router-dom';

import { HomePage } from '../pages/HomePage';
import { paths } from './paths';

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path={paths.home} element={<HomePage />} />
      </Routes>
    </BrowserRouter>
  );
}
FEROUTER

    cat > src/pages/HomePage.tsx <<'FEPAGE'
import { HomeView } from '../features/home';

export function HomePage() {
  return <HomeView />;
}
FEPAGE

    cat > src/App.tsx <<'VTAPP'
import { AppRouter } from './router';

export default function App() {
  return <AppRouter />;
}
VTAPP

  elif [[ "$stack" == "next" ]]; then
    step "Next.js App Router structure (nextjs.org/docs/app/getting-started/project-structure)"

    mkdir -p "src/app/(marketing)" "src/app/(auth)" "src/app/(app)"

    # Root layout — must include <html>/<body>; keep globals.css (Tailwind from create-next-app)
    cat > src/app/layout.tsx <<'NXLAYOUT'
import type { ReactNode } from 'react';

import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
NXLAYOUT

    cat > src/app/loading.tsx <<'NXLOAD'
/** Fallback UI while a route segment loads (optional per segment). */
export default function RootLoading() {
  return (
    <div style={{ padding: 24 }}>
      <p>Loading…</p>
    </div>
  );
}
NXLOAD

    # Route groups — organize URLs without adding path segments (parentheses folders)
    cat > "src/app/(marketing)/layout.tsx" <<'NXMKT'
import type { ReactNode } from 'react';

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return children;
}
NXMKT

    cat > "src/app/(auth)/layout.tsx" <<'NXAUTH'
import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return children;
}
NXAUTH

    cat > "src/app/(app)/layout.tsx" <<'NXAPPGRP'
import type { ReactNode } from 'react';

export default function AppSectionLayout({ children }: { children: ReactNode }) {
  return children;
}
NXAPPGRP

    # Route shell: app/page.tsx is the public entry for `/` (filesystem routing)
    cat > src/app/page.tsx <<'NXPAGE'
import { HomeView } from '@/features/home';

/** Route shell for `/` — add segments under src/app/; keep URLs in src/router/paths.ts */
export default function Page() {
  return <HomeView />;
}
NXPAGE

    cat > src/app/README.structure.md <<'NXSTRUCT'
# App Router layout (Next.js)

This follows [Project structure](https://nextjs.org/docs/app/getting-started/project-structure):

- **`src/app/`** — file-system routing; folders = URL segments (except **route groups** `(name)` and **private folders** `_name`).
- A segment is public when it contains **`page.tsx`** or **`route.ts`** / **`route.js`**.
- **`layout.tsx`** wraps nested segments; root layout must include `<html>` and `<body>`.
- **`loading.tsx`**, **`error.tsx`** — segment-level UI (optional).
- **Route groups** `(marketing)`, `(auth)`, `(app)` — organize code and shared layouts **without** changing the URL.
- **Colocation** — non-route files can live next to `page.tsx` in the same folder.

Shared UI and utilities live under **`src/components/`**, **`src/lib/`**, **`src/services/`**, etc. (see `fe--frontend-structure.mdc`). Feature domains live under **`src/features/`**.
NXSTRUCT
  fi
}

# ── Install FE deps based on checklist 2 selections (called inside client/ subshell)
install_fe_selected_deps() {
  local pkgs=()

  is_on fds_zustand    && pkgs+=(zustand)
  is_on fds_redux      && pkgs+=(@reduxjs/toolkit react-redux)
  is_on fds_jotai      && pkgs+=(jotai)
  is_on fdf_rquery     && pkgs+=(@tanstack/react-query @tanstack/react-query-devtools)
  is_on fdf_swr        && pkgs+=(swr)
  is_on fdform_rhf     && pkgs+=(react-hook-form zod @hookform/resolvers)
  is_on fdr_rrdom      && pkgs+=(react-router-dom)
  is_on fdr_tanrouter  && pkgs+=(@tanstack/react-router)

  if (( ${#pkgs[@]} > 0 )); then
    step "Installing FE deps: ${pkgs[*]}"
    pnpm add "${pkgs[@]}" || return 1
  else
    step "No FE deps selected — skipping pnpm add"
  fi
}

# ── Install Express / Node checklist deps (runs inside server/app-server/ subshell)
install_be_node_selected_deps() {
  local pkgs=() dev_pkgs=()

  is_on be_orm_prisma   && { pkgs+=(@prisma/client); dev_pkgs+=(prisma); }
  is_on be_orm_drizzle  && { pkgs+=(drizzle-orm);      dev_pkgs+=(drizzle-kit); }
  is_on be_orm_typeorm  && { pkgs+=(typeorm reflect-metadata); }
  is_on be_orm_knex     && { pkgs+=(knex); }

  is_on be_auth_passport && { pkgs+=(passport); dev_pkgs+=(@types/passport @types/express); }
  is_on be_auth_jose     && { pkgs+=(jose); }

  is_on be_val_zod  && pkgs+=(zod)
  is_on be_val_joi  && pkgs+=(joi)

  is_on be_http_axios && pkgs+=(axios)
  is_on be_http_ky    && pkgs+=(ky)

  is_on be_log_pino    && pkgs+=(pino pino-http)
  is_on be_log_winston && pkgs+=(winston)

  is_on be_pkg_cors   && { pkgs+=(cors);           dev_pkgs+=(@types/cors); }
  is_on be_pkg_rl     && pkgs+=(express-rate-limit)
  is_on be_pkg_helmet && pkgs+=(helmet)

  is_on be_pkg_swagger && { pkgs+=(swagger-ui-express swagger-jsdoc); dev_pkgs+=(@types/swagger-ui-express @types/swagger-jsdoc); }

  is_on be_queue_bullmq && pkgs+=(bullmq ioredis)

  is_on be_mail_nodemailer && { pkgs+=(nodemailer); dev_pkgs+=(@types/nodemailer); }

  is_on be_pkg_supertest && dev_pkgs+=(supertest @types/supertest)

  if (( ${#pkgs[@]} > 0 )); then
    step "Installing Node BE deps: ${pkgs[*]}"
    pnpm add "${pkgs[@]}" || return 1
  fi
  if (( ${#dev_pkgs[@]} > 0 )); then
    step "Installing Node BE devDeps: ${dev_pkgs[*]}"
    pnpm add -D "${dev_pkgs[@]}" || return 1
  fi
  if (( ${#pkgs[@]} == 0 && ${#dev_pkgs[@]} == 0 )); then
    step "No extra Node BE deps selected — skipping pnpm add"
  fi
  return 0
}

# ── Append FastAPI / Python checklist deps to requirements.txt (no pip install here)
install_be_py_selected_deps() {
  local req_file="${SERVER_AI}/requirements.txt"
  [[ -f "$req_file" ]] || { printf '  %s\n' "${FG_YELLOW}WARN:${RST} missing $req_file — skip BE Python deps append" >&2; return 0; }

  {
    echo ""
    echo "# --- Optional dependencies (bootstrap checklist: BE_Py_Deps) ---"

    is_on py_orm_sa       && echo "alembic>=1.13.0"
    is_on py_orm_sqlmodel && echo "sqlmodel>=0.0.16"
    is_on py_orm_tortoise && { echo "tortoise-orm>=0.20.0"; echo "aerich>=0.7.0"; }

    is_on py_auth_jose    && { echo "python-jose[cryptography]>=3.3.0"; echo "passlib[bcrypt]>=1.7.4"; echo "bcrypt>=4.0.0"; }
    is_on py_auth_authlib && echo "authlib>=1.3.0"

    ( is_on py_http_httpx || is_on py_pkg_pytest ) && echo "httpx>=0.27.0"
    is_on py_http_aiohttp && echo "aiohttp>=3.9.0"

    is_on py_queue_celery && echo "celery[redis]>=5.3.0"
    is_on py_queue_arq    && echo "arq>=0.25.0"

    is_on py_log_loguru    && echo "loguru>=0.7.0"
    is_on py_log_structlog && echo "structlog>=24.1.0"

    is_on py_pkg_slowapi && echo "slowapi>=0.1.9"

    is_on py_pkg_swagger && echo "fastapi-offline>=1.7.6"

    is_on py_mail_fastmail && echo "fastapi-mail>=1.4.0"

    is_on py_pkg_pytest && { echo "pytest>=8.0.0"; echo "pytest-asyncio>=0.23.0"; }
  } >>"$req_file" || return 1
  step "Appended optional Python deps to ${req_file}"
  return 0
}

# Vite + create-vite: thêm alias @/* (tsconfig + vite.config) — shadcn init bắt buộc có path hợp lệ.
ensure_vite_client_path_aliases() {
  [[ -f vite.config.ts ]] || return 0
  need_cmd node
  node <<'NODE'
const fs = require('fs');
const path = require('path');

function stripJsonc(s) {
  s = s.replace(/\/\*[\s\S]*?\*\//g, '');
  s = s.replace(/\/\/[^\n]*/g, '');
  s = s.replace(/,(\s*[\]}])/g, '$1');
  return s;
}

function loadTsconfig(file) {
  const raw = fs.readFileSync(file, 'utf8');
  try {
    return JSON.parse(raw);
  } catch {
    return JSON.parse(stripJsonc(raw));
  }
}

const root = '.';
for (const fname of ['tsconfig.json', 'tsconfig.app.json']) {
  const p = path.join(root, fname);
  if (!fs.existsSync(p)) continue;
  const d = loadTsconfig(p);
  d.compilerOptions = d.compilerOptions || {};
  d.compilerOptions.baseUrl = '.';
  d.compilerOptions.paths = Object.assign({}, d.compilerOptions.paths || {}, {
    '@/*': ['./src/*'],
  });
  fs.writeFileSync(p, JSON.stringify(d, null, 2) + '\n');
}

const viteTs = `import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
`;
fs.writeFileSync(path.join(root, 'vite.config.ts'), viteTs);
NODE
  step "Vite: đã cấu hình @/* trong tsconfig + vite.config.ts (cho shadcn / import)"
}

install_fe_ui_lib() {
  if is_on fdu_shadcn; then
    if ! is_on fdstyle_tw; then
      step "shadcn/ui requires Tailwind — skipping (Tailwind not selected)"
      return 0
    fi
    if [[ -f vite.config.ts ]]; then
      ensure_vite_client_path_aliases || return 1
      step "Initializing shadcn/ui (Vite)"
      bootstrap_pnpm_dlx_retry shadcn@latest init -y -d --template vite || return 1
    elif [[ -f next.config.ts ]] || [[ -f next.config.mjs ]] || [[ -f next.config.js ]]; then
      step "Initializing shadcn/ui (Next.js)"
      bootstrap_pnpm_dlx_retry shadcn@latest init -y -d --template next || return 1
    else
      step "Initializing shadcn/ui"
      bootstrap_pnpm_dlx_retry shadcn@latest init -y -d || return 1
    fi
  elif is_on fdu_antd; then
    step "Installing Ant Design"
    pnpm add antd || return 1
  elif is_on fdu_mui; then
    step "Installing MUI"
    pnpm add @mui/material @emotion/react @emotion/styled || return 1
  fi
}

# ── Frontend: Next.js ────────────────────────────────────────────────────────
scaffold_fe_nextjs() {
  step "Scaffolding Next.js (App Router) → client/"
  cd "$PROJECT_DIR" || die "scaffold_fe_nextjs: cd PROJECT_DIR failed ($PROJECT_DIR)"

  if [[ -d client ]] && [[ ! -f client/package.json ]]; then
    step "Removing incomplete client/ (no package.json) so the app is created inside client/"
    rm -rf client
  fi

  local nx_tailwind_flag="--tailwind"
  is_on fdstyle_tw || nx_tailwind_flag="--no-tailwind"

  if [[ -f client/package.json ]]; then
    step "client/ already exists — skipping create-next-app; syncing deps + layout inside client/"
  else
    bootstrap_pnpm_dlx_retry create-next-app@latest client \
      --typescript $nx_tailwind_flag --eslint --app --src-dir --import-alias "@/*" --yes --use-pnpm \
      || die "create-next-app failed sau nhiều lần thử (mạng/DNS/registry). Thử NPM_CONFIG_REGISTRY hoặc chạy lại khi mạng ổn định."
    [[ -d client ]] || die "client/ was not created after create-next-app (cwd: $PWD)"
    [[ -f client/package.json ]] || die "client/package.json missing"
  fi

  (
    cd client || exit 1
    pnpm install || exit 1

    install_fe_selected_deps || exit 1
    install_fe_ui_lib || exit 1

    apply_client_structure_rules next

    write_client_nvmrc
  ) || die "Next.js client setup failed inside client/"
  step "Frontend (Next.js) ready"
}

# ── Frontend: React + Vite ───────────────────────────────────────────────────
scaffold_fe_vite() {
  step "Scaffolding React + Vite → client/"
  cd "$PROJECT_DIR" || die "scaffold_fe_vite: cd PROJECT_DIR failed ($PROJECT_DIR)"

  if [[ -d client ]] && [[ ! -f client/package.json ]]; then
    step "Removing incomplete client/ (no package.json) so Vite app is created inside client/"
    rm -rf client
  fi

  if [[ -f client/package.json ]]; then
    step "client/ already exists — skipping create-vite; syncing deps + Tailwind + layout inside client/"
  else
    # create-vite mặc định chạy `pnpm install` + bật dev server — gây treo/gián đoạn bootstrap.
    # _VITE_TEST_CLI=1 (nội bộ upstream Vite) chỉ scaffold + bỏ qua install & dev; script vẫn `pnpm install` sau.
    step "create-vite — chỉ tạo file (không chạy dev server)"
    _VITE_TEST_CLI=1 bootstrap_pnpm_dlx_retry create-vite@latest client --template react-ts \
      || die "create-vite failed sau nhiều lần thử (mạng/DNS/registry). Thử NPM_CONFIG_REGISTRY hoặc chạy lại khi mạng ổn định."
    [[ -d client ]] || die "client/ was not created after create-vite (cwd: $PWD)"
    [[ -f client/package.json ]] || die "client/package.json missing"
  fi

  (
    cd client || exit 1
    pnpm install || exit 1

    install_fe_selected_deps || exit 1

    if is_on fdstyle_tw; then
      pnpm add -D tailwindcss@^3.4.0 postcss autoprefixer || exit 1

      mkdir -p src/styles

      cat > src/styles/globals.css <<'VTCSS'
@tailwind base;
@tailwind components;
@tailwind utilities;
VTCSS

      if grep -q "index.css" src/main.tsx 2>/dev/null; then
        sed -i.bak 's#./index.css#./styles/globals.css#g' src/main.tsx || true
        rm -f src/main.tsx.bak
      fi

      cat > tailwind.config.js <<'VTTW'
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {} },
  plugins: [],
}
VTTW

      cat > postcss.config.js <<'VTPC'
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}
VTPC
    fi

    install_fe_ui_lib || exit 1

    mkdir -p src/features src/lib

    apply_client_structure_rules vite

    write_client_nvmrc
  ) || die "Vite client setup failed inside client/"
  step "Frontend (Vite) ready"
}

# ── app-server: empty layers + docs (be--nodejs-structure.mdc)
apply_app_server_structure_rules() {
  step "server/app-server layout (rules: be--nodejs-structure)"
  mkdir -p tests/e2e
  touch config/.gitkeep routes/.gitkeep controllers/.gitkeep services/.gitkeep models/.gitkeep
  touch middlewares/.gitkeep validators/.gitkeep utils/.gitkeep tests/e2e/.gitkeep

  cat > config/env.ts <<'BEENV'
/** Central env accessors — extend per project. */
export const env = {
  port: Number(process.env.PORT ?? 3000),
} as const;
BEENV

  cat > README.structure.md <<'BESTRUCT'
# `server/app-server/` layout (Express + TypeScript)

Layers (see `be--nodejs-structure.mdc` in your Cursor rules):

`config/` → `routes/` → `middlewares/` → `validators/` → `controllers/` → `services/` → `models/` → DB

- **routes/** — map URL + verb to controller (no business logic).
- **controllers/** — HTTP boundary; call services; no DB queries.
- **services/** — business logic and orchestration.
- **models/** — data access / schema.
- **middlewares/** — auth, logging, error handler (last).
- **validators/** — Zod/Joi at the boundary.
- **tests/unit/** — services, utils | **tests/integration/** — HTTP routes
BESTRUCT
}

# ── Backend: Express ─────────────────────────────────────────────────────────
scaffold_be_express() {
  step "Scaffolding Express → ${SERVER_APP}/"
  cd "$PROJECT_DIR" || die "scaffold_be_express: cd PROJECT_DIR failed ($PROJECT_DIR)"
  mkdir -p "$SERVER_APP"
  (
    cd "$SERVER_APP" || exit 1

    cat > package.json <<'BEPKG'
{
  "name": "app-server",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "vitest run"
  },
  "dependencies": {
    "express": "^5.0.0"
  },
  "devDependencies": {
    "@types/express": "^5.0.0",
    "@types/node": "^22.0.0",
    "tsx": "^4.0.0",
    "typescript": "^5.0.0",
    "vitest": "^2.0.0"
  }
}
BEPKG

    cat > tsconfig.json <<'BETS'
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "Bundler",
    "outDir": "dist",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["**/*.ts"]
}
BETS

    mkdir -p config routes controllers services models middlewares validators utils tests/{unit,integration}
    apply_app_server_structure_rules

    if is_on be_pkg_swagger; then
    cat > app.ts <<'BEAPP'
import express from 'express';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: { title: 'app-server API', version: '1.0.0' },
  },
  apis: ['./routes/*.ts', './app.ts'],
});

export function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  // app.use('/api', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND' });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  });

  return app;
}
BEAPP
    else
    cat > app.ts <<'BEAPP'
import express from 'express';

export function createApp() {
  const app = express();
  app.use(express.json());

  // app.use('/api', apiRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'NOT_FOUND' });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({ error: 'INTERNAL_ERROR' });
  });

  return app;
}
BEAPP
    fi

    cat > server.ts <<'BESRV'
import { createApp } from './app';

const port = Number(process.env.PORT ?? 3000);
const app = createApp();

app.listen(port, () => {
  console.log(`[app-server] listening on :${port}`);
});
BESRV

    pnpm install || exit 1

    install_be_node_selected_deps || exit 1

    write_app_server_nvmrc
  ) || die "Express app-server setup failed"
  step "Backend (Express) ready"
}

# ── ai-server: layered layout (backend-fastapi-structure.mdc)
apply_ai_server_layered_structure() {
  step "${SERVER_AI} layout (rules: backend-fastapi-structure)"

  touch "${SERVER_AI}/app/services/__init__.py"
  touch "${SERVER_AI}/app/repositories/__init__.py"
  touch "${SERVER_AI}/app/models/__init__.py"
  touch "${SERVER_AI}/app/schemas/__init__.py"
  touch "${SERVER_AI}/app/utils/__init__.py"
  touch "${SERVER_AI}/app/api/v1/endpoints/__init__.py"

  cat > "${SERVER_AI}/app/core/__init__.py" <<'PYCOREINIT'
"""Global config, security, constants."""
PYCOREINIT

  cat > "${SERVER_AI}/app/core/config.py" <<'PYCFG'
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "AI Service"
    database_url: str = "sqlite:///./local.db"


settings = Settings()
PYCFG

  cat > "${SERVER_AI}/app/core/security.py" <<'PYSEC'
"""Auth helpers, API keys, JWT — extend per project."""
PYSEC

  cat > "${SERVER_AI}/app/db/__init__.py" <<'PYDBINIT'
"""DB session and migrations."""
PYDBINIT

  cat > "${SERVER_AI}/app/db/session.py" <<'PYDBSESS'
from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

engine = create_engine(settings.database_url, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
PYDBSESS

  cat > "${SERVER_AI}/app/api/v1/endpoints/health.py" <<'PYHEALTH'
from fastapi import APIRouter

router = APIRouter()


@router.get("/health", summary="Liveness")
def health() -> dict[str, str]:
    return {"status": "ok"}
PYHEALTH

  cat > "${SERVER_AI}/app/api/v1/router.py" <<'PYV1ROUT'
from fastapi import APIRouter

from app.api.v1.endpoints import health

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
PYV1ROUT

  if is_on py_pkg_swagger; then
  cat > "${SERVER_AI}/app/main.py" <<'FAPI_OFF'
from fastapi_offline import FastAPIOffline

from app.api.v1.router import api_router


def create_app() -> FastAPIOffline:
    application = FastAPIOffline(title="AI Service")
    application.include_router(api_router)
    return application


app = create_app()
FAPI_OFF
  else
  cat > "${SERVER_AI}/app/main.py" <<'FAPI'
from fastapi import FastAPI

from app.api.v1.router import api_router


def create_app() -> FastAPI:
    application = FastAPI(title="AI Service")
    application.include_router(api_router)
    return application


app = create_app()
FAPI
  fi

  cat > "${SERVER_AI}/README.structure.md" <<'FASTSTRUCT'
# `server/ai-server/` layout (FastAPI)

Layers (see `backend-fastapi-structure.mdc`):

**Client** → `app/api/v1/endpoints/` → `app/services/` → `app/repositories/` → DB (`app/models/`, `app/db/`)

- **api/** — routing only; no business logic in endpoints.
- **services/** — business logic.
- **repositories/** — SQLAlchemy queries only.
- **models/** — ORM models.
- **schemas/** — Pydantic request/response models.
- **core/** — `config.py`, `security.py`.
- **db/** — `session.py`, migrations.
- **utils/** — shared helpers.

Use absolute imports: `from app.core.config import settings`.
FASTSTRUCT
}

# ── Backend: FastAPI ─────────────────────────────────────────────────────────
scaffold_be_fastapi() {
  step "Scaffolding FastAPI → ${SERVER_AI}/"
  cd "$PROJECT_DIR" || die "scaffold_be_fastapi: cd PROJECT_DIR failed ($PROJECT_DIR)"
  command -v conda &>/dev/null || { bootstrap_try_load_conda || true; }
  need_cmd conda

  [[ -n "${FASTAPI_CONDA_ENV_NAME:-}" ]] || die "Thiếu FASTAPI_CONDA_ENV_NAME — prompt_fastapi_conda phải chạy trước scaffold."
  [[ -n "${FASTAPI_CONDA_PYTHON:-}" ]] || die "Thiếu FASTAPI_CONDA_PYTHON — prompt_fastapi_conda phải chạy trước scaffold."

  step "Conda env: ${FASTAPI_CONDA_ENV_NAME} (python=${FASTAPI_CONDA_PYTHON})"
  if conda run -n "$FASTAPI_CONDA_ENV_NAME" python -V &>/dev/null; then
    step "Env conda đã tồn tại — bỏ qua conda create, chỉ cập nhật file + pip install"
  else
    conda create -y -n "$FASTAPI_CONDA_ENV_NAME" "python=$FASTAPI_CONDA_PYTHON" \
      || die "conda create failed (kiểm tra tên env, phiên bản Python, và conda trên PATH)."
  fi

  mkdir -p "${SERVER_AI}/app/"{api/v1/endpoints,services,repositories,models,schemas,core,db,utils}
  mkdir -p "${SERVER_AI}/tests"

  touch "${SERVER_AI}/app/__init__.py"
  touch "${SERVER_AI}/app/api/__init__.py"
  touch "${SERVER_AI}/app/api/v1/__init__.py"

  cat > "${SERVER_AI}/requirements.txt" <<'FAREQ'
fastapi>=0.110.0
uvicorn[standard]>=0.27.0
pydantic>=2.0.0
pydantic-settings>=2.0.0
python-dotenv>=1.0.0
sqlalchemy>=2.0.0
FAREQ

  apply_ai_server_layered_structure

  install_be_py_selected_deps || die "install_be_py_selected_deps failed"

  {
    printf '%s\n' "# Ghi chú bootstrap — conda cho ${SERVER_AI}"
    printf '%s\n' "CONDA_ENV_NAME=${FASTAPI_CONDA_ENV_NAME}"
    printf '%s\n' "CONDA_PYTHON_VERSION=${FASTAPI_CONDA_PYTHON}"
    printf '%s\n' "# Cài đặt: conda activate ${FASTAPI_CONDA_ENV_NAME} && pip install -r requirements.txt"
  } > "${SERVER_AI}/conda-env.bootstrap.txt"

  cat > "${SERVER_AI}/README.md" <<ENDFAREADME
# FastAPI AI Service

Layered layout is documented in \`README.structure.md\` (Cursor rule: \`backend-fastapi-structure.mdc\`).

## Môi trường conda (đã cấu hình khi bootstrap)

- **Tên env:** \`${FASTAPI_CONDA_ENV_NAME}\`
- **Python:** \`${FASTAPI_CONDA_PYTHON}\`
- Dependencies đã được \`pip install -r requirements.txt\` trong env này khi chạy scaffold (chạy lại pip nếu bạn sửa file requirements).

## Quick start

\`\`\`bash
conda activate ${FASTAPI_CONDA_ENV_NAME}
cd ${SERVER_AI}
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
\`\`\`
ENDFAREADME

  if is_on rag_enable; then
    scaffold_rag
  fi

  local req_abs="${PROJECT_DIR}/${SERVER_AI}/requirements.txt"
  step "pip install trong conda env \`${FASTAPI_CONDA_ENV_NAME}\` ← requirements.txt"
  conda run -n "$FASTAPI_CONDA_ENV_NAME" python -m pip install --upgrade pip \
    || die "pip upgrade trong conda env failed"
  conda run -n "$FASTAPI_CONDA_ENV_NAME" python -m pip install -r "$req_abs" \
    || die "pip install -r requirements.txt failed (conda env: ${FASTAPI_CONDA_ENV_NAME})"

  step "Backend (FastAPI) ready"
}

# ── RAG Pipeline ─────────────────────────────────────────────────────────────
scaffold_rag() {
  step "Setting up RAG pipeline → ${SERVER_AI}/app/rag/"
  mkdir -p "${SERVER_AI}/app/rag"
  touch "${SERVER_AI}/app/rag/__init__.py"

  local vdb_id; vdb_id=$(sel_id rag_vdb)
  local fw_id;  fw_id=$(sel_id rag_fw)

  # Append RAG deps to requirements.txt
  {
    echo ""
    echo "# RAG dependencies"

    case "$fw_id" in
      rag_lc) echo "langchain>=0.2.0"; echo "langchain-community>=0.2.0" ;;
      rag_li) echo "llama-index>=0.10.0" ;;
    esac

    case "$vdb_id" in
      rag_pgvec)  echo "pgvector>=0.2.0";       echo "psycopg2-binary>=2.9.0" ;;
      rag_chroma) echo "chromadb>=0.4.0" ;;
      rag_pine)   echo "pinecone-client>=3.0.0" ;;
      rag_qdrant) echo "qdrant-client>=1.7.0" ;;
    esac

    echo "sentence-transformers>=2.3.0"
  } >> "${SERVER_AI}/requirements.txt"

  cat > "${SERVER_AI}/app/rag/config.py" <<'RAGCFG'
import os

VECTOR_DB_TYPE = os.getenv("VECTOR_DB_TYPE", "pgvector")
EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2")
CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "512"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "50"))
RAGCFG

  cat > "${SERVER_AI}/app/rag/retriever.py" <<'RAGRET'
"""
Placeholder retriever — implement vector store connection and query logic here.
"""

def retrieve(query: str, top_k: int = 5) -> list[dict]:
    raise NotImplementedError("Connect your vector DB and implement retrieval.")
RAGRET

  step "RAG pipeline configured"
}

# ── Docker Compose ───────────────────────────────────────────────────────────
needs_docker() {
  is_on db_pg || is_on db_mongo || is_on prj_redis || is_on prj_minio \
    || is_on rag_pgvec || is_on rag_chroma || is_on rag_qdrant || is_on prj_docker
}

gen_docker_compose() {
  needs_docker || return 0
  step "Generating docker-compose.yml"

  local svc="" vol=""

  # PostgreSQL / pgvector
  if is_on db_pg || is_on rag_pgvec; then
    local pg_img="postgres:16-alpine"
    is_on rag_pgvec && pg_img="pgvector/pgvector:pg16"
    svc+="
  postgres:
    image: ${pg_img}
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: app
    ports:
      - \"5432:5432\"
    volumes:
      - pgdata:/var/lib/postgresql/data"
    vol+="
  pgdata:"
  fi

  # MongoDB
  if is_on db_mongo; then
    svc+="
  mongodb:
    image: mongo:7
    ports:
      - \"27017:27017\"
    volumes:
      - mongodata:/data/db"
    vol+="
  mongodata:"
  fi

  # Redis
  if is_on prj_redis; then
    svc+="
  redis:
    image: redis:7-alpine
    ports:
      - \"6379:6379\""
  fi

  # MinIO
  if is_on prj_minio; then
    svc+="
  minio:
    image: minio/minio:latest
    command: server /data --console-address \":9001\"
    environment:
      MINIO_ROOT_USER: minioadmin
      MINIO_ROOT_PASSWORD: minioadmin
    ports:
      - \"9000:9000\"
      - \"9001:9001\"
    volumes:
      - miniodata:/data"
    vol+="
  miniodata:"
  fi

  # Chroma (vector DB)
  if is_on rag_chroma; then
    svc+="
  chroma:
    image: chromadb/chroma:latest
    ports:
      - \"8100:8000\"
    volumes:
      - chromadata:/chroma/chroma"
    vol+="
  chromadata:"
  fi

  # Qdrant (vector DB)
  if is_on rag_qdrant; then
    svc+="
  qdrant:
    image: qdrant/qdrant:latest
    ports:
      - \"6333:6333\"
      - \"6334:6334\"
    volumes:
      - qdrantdata:/qdrant/storage"
    vol+="
  qdrantdata:"
  fi

  # Write file
  if [[ -n "$vol" ]]; then
    cat > docker-compose.yml <<DCOMPOSE
services:${svc}

volumes:${vol}
DCOMPOSE
  else
    cat > docker-compose.yml <<DCOMPOSE
services:${svc}
DCOMPOSE
  fi

  step "docker-compose.yml ready"
}

# ── .env + .env.example per package (client, server/app-server, server/ai-server) ──────────
write_env_pair() {
  local dir="$1"
  local body="$2"
  mkdir -p "$dir"
  printf '%b' "$body" > "${dir}/.env.example"
  printf '%b' "$body" > "${dir}/.env"
  step "Created ${dir}/.env.example and ${dir}/.env"
}

gen_per_package_env_files() {
  local c root_idx

  # --- client (Next.js / Vite) ---
  if is_on fe_nextjs || is_on fe_vite; then
    c="# Generated by ${SCRIPT_NAME} — copy to tweak; .env is gitignored.\n"
    c+="NODE_ENV=development\n"
    if is_on fe_nextjs; then
      c+="\n# Next.js (public vars must be prefixed NEXT_PUBLIC_)\n"
      c+="NEXT_PUBLIC_APP_URL=http://localhost:3000\n"
      if is_on be_express; then
        c+="NEXT_PUBLIC_API_BASE_URL=http://localhost:4000\n"
      else
        c+="NEXT_PUBLIC_API_BASE_URL=http://localhost:3000\n"
      fi
    else
      c+="\n# Vite (public vars must be prefixed VITE_)\n"
      c+="VITE_APP_TITLE=App\n"
      if is_on be_express; then
        c+="VITE_API_BASE_URL=http://localhost:4000\n"
      else
        c+="VITE_API_BASE_URL=http://localhost:3000\n"
      fi
    fi
    write_env_pair "client" "$c"
  fi

  # --- server/app-server (Express) ---
  if is_on be_express; then
    c="# Generated by ${SCRIPT_NAME}\n"
    c+="NODE_ENV=development\n"
    if is_on fe_nextjs || is_on fe_vite; then
      c+="PORT=4000\n"
    else
      c+="PORT=3000\n"
    fi
    c+="\n# CORS — set to your client origin(s)\n"
    if is_on fe_vite; then
      c+="CORS_ORIGIN=http://localhost:5173\n"
    elif is_on fe_nextjs; then
      c+="CORS_ORIGIN=http://localhost:3000\n"
    else
      c+="# CORS_ORIGIN=http://localhost:5173\n"
    fi
    c+="\n"
    if is_on db_pg || is_on rag_pgvec; then
      c+="# PostgreSQL\nDATABASE_URL=postgresql://postgres:postgres@localhost:5432/app\n\n"
    fi
    is_on db_mongo && c+="# MongoDB\nMONGODB_URI=mongodb://localhost:27017/app\n\n"
    is_on prj_redis && c+="# Redis\nREDIS_URL=redis://localhost:6379\n\n"
    if is_on prj_minio; then
      c+="# MinIO\nMINIO_ENDPOINT=localhost:9000\nMINIO_ACCESS_KEY=minioadmin\nMINIO_SECRET_KEY=minioadmin\n\n"
    fi
    write_env_pair "${SERVER_APP}" "$c"
  fi

  # --- server/ai-server (FastAPI) ---
  if is_on be_fastapi; then
    c="# Generated by ${SCRIPT_NAME} — pydantic-settings reads these (see app/core/config.py).\n"
    c+="APP_NAME=AI Service\n"
    c+="DATABASE_URL=sqlite:///./local.db\n"
    c+="\n"
    if is_on db_pg || is_on rag_pgvec; then
      c+="# Example PostgreSQL (uncomment to use instead of SQLite)\n"
      c+="# DATABASE_URL=postgresql://postgres:postgres@localhost:5432/app\n\n"
    fi
    is_on prj_redis && c+="REDIS_URL=redis://localhost:6379\n\n"

    if is_on rag_enable; then
      c+="# RAG / vector (set as needed)\n"
      c+="VECTOR_DB_TYPE=pgvector\n"
      c+="EMBEDDING_MODEL=all-MiniLM-L6-v2\n"
      c+="CHUNK_SIZE=512\n"
      c+="CHUNK_OVERLAP=50\n"
      case "$(sel_id rag_vdb)" in
        rag_pine)  c+="# PINECONE_API_KEY=\n# PINECONE_INDEX=\n" ;;
        rag_qdrant) c+="QDRANT_URL=http://localhost:6333\n" ;;
        rag_chroma) c+="CHROMA_HOST=localhost\nCHROMA_PORT=8100\n" ;;
        *) ;;
      esac
      c+="\n"
    fi

    write_env_pair "${SERVER_AI}" "$c"
  fi

  # Optional root pointer (no secrets — per-package envs are canonical)
  root_idx="# Environment variables live next to each service:\n"
  root_idx+="# - client/.env\n# - ${SERVER_APP}/.env\n# - ${SERVER_AI}/.env\n"
  printf '%b' "$root_idx" > .env.example
  step "Created root .env.example (index only)"
}

# ── .cursor rules/skills ────────────────────────────────────────────────────
scaffold_cursor() {
  is_on prj_cursor || return 0
  step "Setting up .cursor/"
  mkdir -p .cursor/{rules,skills}

  if [[ -z "$CURSOR_RULES_GIT_URL" ]]; then
    cat > .cursor/README.md <<'CURREADME'
# .cursor

`rules/` and `skills/` are empty. Add files here or re-run the bootstrap and paste a Git repo URL to clone.
CURREADME
    step "Created empty .cursor/rules and .cursor/skills (no clone URL)"
    return 0
  fi

  local clone_url tmp clone_dir
  clone_url="$(normalize_git_clone_url "$CURSOR_RULES_GIT_URL")"
  [[ -n "$clone_url" ]] || die "Could not parse rules repo URL: $CURSOR_RULES_GIT_URL"

  tmp="$(mktemp -d "${TMPDIR:-/tmp}/cursor-rules-XXXXXX")" || die "mktemp failed"
  clone_dir="$tmp/repo"
  step "Cloning rules repo (shallow): $clone_url"
  if ! git clone --depth 1 "$clone_url" "$clone_dir" 2>/dev/null; then
    rm -rf "$tmp"
    die "git clone failed. Check URL and network: $clone_url"
  fi

  local copied=false
  if [[ -d "$clone_dir/rules" ]]; then
    cp -a "$clone_dir/rules/." ".cursor/rules/"
    step "Copied rules/ from cloned repo"
    copied=true
  fi
  if [[ -d "$clone_dir/skills" ]]; then
    cp -a "$clone_dir/skills/." ".cursor/skills/"
    step "Copied skills/ from cloned repo"
    copied=true
  fi

  # Some repos keep rules under .cursor/rules in the remote
  if [[ -d "$clone_dir/.cursor/rules" ]]; then
    cp -a "$clone_dir/.cursor/rules/." ".cursor/rules/"
    step "Copied .cursor/rules/ from cloned repo"
    copied=true
  fi
  if [[ -d "$clone_dir/.cursor/skills" ]]; then
    cp -a "$clone_dir/.cursor/skills/." ".cursor/skills/"
    step "Copied .cursor/skills/ from cloned repo"
    copied=true
  fi

  rm -rf "$tmp"

  if ! $copied; then
    printf '  %s\n' "${FG_YELLOW}WARN: Cloned repo had no rules/, skills/, or .cursor/rules|skills. Folders left empty.${RST}"
  fi
}

# ── Git init ─────────────────────────────────────────────────────────────────
scaffold_git() {
  is_on prj_git || return 0

  if [[ -d .git ]]; then
    step "Git repository already exists — skipping git init"
  else
    if git init -b main -q 2>/dev/null; then
      :
    else
      git init -q
    fi
    step "Initialized git repository"
  fi

  if git branch -M main 2>/dev/null; then
    step "Default branch: main (git branch -M main)"
  else
    printf '  %s\n' "${FG_YELLOW}WARN: git branch -M main failed (very old Git or unusual repo); set default branch manually.${RST}"
  fi

  if [[ -n "$GIT_REMOTE_URL" ]]; then
    local url
    url="$(trim_ws "$GIT_REMOTE_URL")"
    if git remote get-url origin &>/dev/null; then
      git remote set-url origin "$url"
      step "Set git remote origin → $url"
    else
      git remote add origin "$url"
      step "Added git remote origin → $url"
    fi
  fi
}

# =============================================================================
# 13. EXECUTE SCAFFOLD (orchestrator)
# =============================================================================
write_bootstrap_config_md() {
  local f="$PROJECT_DIR/config-bootstrapping-tool.md"
  local ts
  ts="$(date -Iseconds 2>/dev/null || date)"

  {
    printf '%s\n' "# Cấu hình bootstrap (snapshot checklist)"
    printf '%s\n' ""
    printf '%s\n' "File được tạo tự động bởi \`${SCRIPT_NAME}\` — **${ts}**."
    printf '%s\n' ""
    printf '%s\n' "## Dự án"
    printf '%s\n' "- **Tên:** \`${PROJECT_NAME}\`"
    printf '%s\n' "- **Thư mục:** \`${PROJECT_DIR}\`"
    if $USE_EXISTING_DIR; then
      printf '%s\n' "- **Dùng thư mục sẵn có:** Có"
    else
      printf '%s\n' "- **Dùng thư mục sẵn có:** Không"
    fi
    printf '%s\n' ""
    printf '%s\n' "## Frontend"
    printf '%s\n' "- **Framework:** $(sel_label fe_fw)"
    printf '%s\n' "- **Node (client):** $(sel_label node_fe)"
    if is_on fe_nextjs || is_on fe_vite; then
      printf '%s\n' ""
      printf '%s\n' "### Frontend Dependencies"
      printf '%s\n' "- **State Management:** $(sel_label fe_state)"
      printf '%s\n' "- **Data Fetching:** $(sel_label fe_fetch)"
      if is_on fdform_rhf; then printf '%s\n' "- **Form:** react-hook-form + zod + @hookform/resolvers"; else printf '%s\n' "- **Form:** (không cài)"; fi
      if is_on fe_vite; then printf '%s\n' "- **Routing:** $(sel_label fe_router)"; fi
      if is_on fdstyle_tw; then printf '%s\n' "- **Styling:** Tailwind CSS"; else printf '%s\n' "- **Styling:** (không cài)"; fi
      printf '%s\n' "- **UI Library:** $(sel_label fe_uilib)"
    fi
    printf '%s\n' ""
    printf '%s\n' "## Backend"
    if is_on be_express; then printf '%s\n' "- **Express (\`${SERVER_APP}/\`):** Có"; else printf '%s\n' "- **Express (\`${SERVER_APP}/\`):** Không"; fi
    if is_on be_fastapi; then printf '%s\n' "- **FastAPI (\`${SERVER_AI}/\`):** Có"; else printf '%s\n' "- **FastAPI (\`${SERVER_AI}/\`):** Không"; fi
    if is_on be_fastapi; then
      printf '%s\n' "- **Conda env (ai-server):** \`${FASTAPI_CONDA_ENV_NAME}\`"
      printf '%s\n' "- **Python (conda):** \`${FASTAPI_CONDA_PYTHON}\`"
    fi
    if is_on be_express; then printf '%s\n' "- **Node (app-server):** $(sel_label node_srv)"; fi
    if is_on be_express; then
      printf '%s\n' ""
      printf '%s\n' "### Node backend dependencies (\`${SERVER_APP}/\`)"
      printf '%s\n' "- **ORM / DB client:** $(sel_label be_orm)"
      printf '%s\n' "- **Authentication:** $(sel_label be_auth)"
      printf '%s\n' "- **Validation:** $(sel_label be_val)"
      printf '%s\n' "- **HTTP client:** $(sel_label be_http)"
      printf '%s\n' "- **Logging:** $(sel_label be_log)"
      if is_on be_pkg_cors; then printf '%s\n' "- **cors:** Có"; else printf '%s\n' "- **cors:** Không"; fi
      if is_on be_pkg_rl; then printf '%s\n' "- **express-rate-limit:** Có"; else printf '%s\n' "- **express-rate-limit:** Không"; fi
      if is_on be_pkg_helmet; then printf '%s\n' "- **helmet:** Có"; else printf '%s\n' "- **helmet:** Không"; fi
      if is_on be_pkg_swagger; then printf '%s\n' "- **Swagger (swagger-ui-express + swagger-jsdoc):** Có"; else printf '%s\n' "- **Swagger:** Không"; fi
      printf '%s\n' "- **Job queue:** $(sel_label be_queue)"
      printf '%s\n' "- **Email:** $(sel_label be_mail)"
      if is_on be_pkg_supertest; then printf '%s\n' "- **supertest:** Có"; else printf '%s\n' "- **supertest:** Không"; fi
    fi
    if is_on be_fastapi; then
      printf '%s\n' ""
      printf '%s\n' "### Python backend dependencies (\`${SERVER_AI}/\`)"
      printf '%s\n' "- **ORM / database:** $(sel_label py_orm)"
      printf '%s\n' "- **Authentication:** $(sel_label py_auth)"
      printf '%s\n' "- **HTTP client:** $(sel_label py_http)"
      printf '%s\n' "- **Task queue:** $(sel_label py_queue)"
      printf '%s\n' "- **Logging:** $(sel_label py_log)"
      printf '%s\n' "- **CORS:** Built-in FastAPI/Starlette (không thêm gói pip)"
      if is_on py_pkg_slowapi; then printf '%s\n' "- **slowapi:** Có"; else printf '%s\n' "- **slowapi:** Không"; fi
      if is_on py_pkg_swagger; then printf '%s\n' "- **Swagger (fastapi-offline):** Có"; else printf '%s\n' "- **Swagger (fastapi-offline):** Không"; fi
      printf '%s\n' "- **Email:** $(sel_label py_mail)"
      if is_on py_pkg_pytest; then printf '%s\n' "- **pytest + pytest-asyncio (+ httpx cho TestClient):** Có"; else printf '%s\n' "- **pytest stack:** Không"; fi
    fi
    printf '%s\n' ""
    printf '%s\n' "## AI / RAG"
    if is_on be_fastapi && is_on rag_enable; then
      printf '%s\n' "- **RAG:** Có"
      printf '%s\n' "- **Vector DB:** $(sel_label rag_vdb)"
      printf '%s\n' "- **Framework:** $(sel_label rag_fw)"
    else
      printf '%s\n' "- **RAG:** Không (hoặc FastAPI / RAG tắt)"
    fi
    printf '%s\n' ""
    printf '%s\n' "## Database (cờ trong checklist)"
    if is_on db_pg; then printf '%s\n' "- **PostgreSQL:** Có"; fi
    if is_on db_mongo; then printf '%s\n' "- **MongoDB:** Có"; fi
    if is_on db_sqlite; then printf '%s\n' "- **SQLite:** Có"; fi
    if ! is_on db_pg && ! is_on db_mongo && ! is_on db_sqlite; then
      printf '%s\n' "- *(Không chọn mục Database nào)*"
    fi
    printf '%s\n' ""
    printf '%s\n' "## Công cụ dự án"
    if is_on prj_git; then printf '%s\n' "- **Git init:** Có"; else printf '%s\n' "- **Git init:** Không"; fi
    if is_on prj_git && [[ -n "$(trim_ws "${GIT_REMOTE_URL:-}")" ]]; then
      printf '%s\n' "- **Git remote (${GIT_REMOTE_PROTO}):** \`${GIT_REMOTE_URL}\`"
    elif is_on prj_git; then
      printf '%s\n' "- **Git remote:** (không đặt)"
    fi
    if is_on prj_cursor; then printf '%s\n' "- **.cursor (clone rules):** Có"; else printf '%s\n' "- **.cursor (clone rules):** Không"; fi
    if is_on prj_cursor && [[ -n "$(trim_ws "${CURSOR_RULES_GIT_URL:-}")" ]]; then
      printf '%s\n' "  - **Protocol:** \`${CURSOR_RULES_PROTO}\`"
      printf '%s\n' "  - **URL:** \`${CURSOR_RULES_GIT_URL}\`"
    elif is_on prj_cursor; then
      printf '%s\n' "  - **URL:** (rỗng — chỉ tạo thư mục .cursor)"
    fi
    if is_on prj_docker; then printf '%s\n' "- **Docker Compose (tuỳ chọn checklist):** Có"; else printf '%s\n' "- **Docker Compose (tuỳ chọn checklist):** Không"; fi
    if is_on prj_minio; then printf '%s\n' "- **MinIO:** Có"; else printf '%s\n' "- **MinIO:** Không"; fi
    if is_on prj_redis; then printf '%s\n' "- **Redis:** Có"; else printf '%s\n' "- **Redis:** Không"; fi
    printf '%s\n' ""
    printf '%s\n' "## Ghi chú"
    printf '%s\n' "- **Frontend** luôn nằm trong \`client/\`: mã nguồn chính là \`client/src/\` (đúng với monorepo — \`client\` là app FE)."
    printf '%s\n' "- **Backend Node (Express)** nằm trong \`${SERVER_APP}/\`; **FastAPI (AI)** trong \`${SERVER_AI}/\` — cùng cha \`server/\`."
    printf '%s\n' "- Nếu từng thấy \`src/\` hoặc \`tailwind.config.js\` ở **root** repo (cạnh \`package.json\` gốc): đó là lỗi cũ — có thể xóa các path đó ở root; FE chuẩn chỉ trong \`client/\`."
    printf '%s\n' "- Thư mục \`client/\` không có \`package.json\` (chạy dở): lần chạy bootstrap sau sẽ xóa và tạo lại \`client/\` đầy đủ."
    printf '%s\n' ""
  } > "$f"
  step "Wrote config-bootstrapping-tool.md"
}

execute_scaffold() {
  printf '\n'
  printf '  %s\n' "${BOLD}${FG_WHITE}═══ SCAFFOLDING ════════════════════════════════════${RST}"
  printf '\n'

  # Phải tạo thư mục trước khi cd — mkdir chỉ nằm trong scaffold_workspace(), gọi sau bước này.
  if ! $USE_EXISTING_DIR; then
    mkdir -p "$PROJECT_DIR" || die "execute_scaffold: cannot create PROJECT_DIR ($PROJECT_DIR)"
  fi
  cd "$PROJECT_DIR" || die "execute_scaffold: cannot cd to PROJECT_DIR ($PROJECT_DIR)"

  local steps_total=1
  is_on prj_git && ((steps_total++))
  is_on prj_cursor && ((steps_total++))
  is_on fe_nextjs && ((steps_total++))
  is_on fe_vite && ((steps_total++))
  is_on be_express && ((steps_total++))
  is_on be_fastapi && ((steps_total++))
  ((steps_total += 3)) # docker compose pass, env files, config snapshot

  local step_i=0
  scaffold_phase() {
    local msg="$1"
    ((step_i++))
    local pct=$(( step_i * 100 / steps_total ))
    (( pct > 100 )) && pct=100
    printf '  %s[%3d%%%s] %s\n' "${BOLD}${FG_CYAN}" "$pct" "${RST}" "$msg"
  }

  scaffold_phase "Workspace & root files"
  scaffold_workspace

  if is_on prj_git; then
    scaffold_phase "Git repository"
    scaffold_git
  fi

  if is_on prj_cursor; then
    scaffold_phase ".cursor (rules / skills)"
    scaffold_cursor
  fi

  if is_on fe_nextjs; then
    scaffold_phase "Frontend — Next.js → client/"
    scaffold_fe_nextjs
  fi
  if is_on fe_vite; then
    scaffold_phase "Frontend — Vite → client/"
    scaffold_fe_vite
  fi
  if is_on be_express; then
    scaffold_phase "Backend — Express → ${SERVER_APP}/"
    scaffold_be_express
  fi
  if is_on be_fastapi; then
    scaffold_phase "Backend — FastAPI → ${SERVER_AI}/"
    scaffold_be_fastapi
  fi

  scaffold_phase "Docker Compose (nếu bật trong checklist)"
  gen_docker_compose

  scaffold_phase "Biến môi trường (.env.example / .env)"
  gen_per_package_env_files

  scaffold_phase "Lưu snapshot checklist → config-bootstrapping-tool.md"
  write_bootstrap_config_md

  printf '\n  %s\n' "${BOLD}${FG_GREEN}Hoàn tất 100%% — scaffold xong.${RST}"
}

# =============================================================================
# 14. DONE SCREEN
# =============================================================================
show_done() {
  printf '\n'
  printf '  %s\n' "${BOLD}${FG_GREEN}═══ PROJECT CREATED ════════════════════════════════${RST}"
  printf '\n'
  printf '  %s\n' "${BOLD}Project:${RST}  ${PROJECT_NAME}"
  printf '  %s\n' "${BOLD}Location:${RST} ${PROJECT_DIR}"
  printf '\n'
  printf '  %s\n' "${BOLD}Next steps:${RST}"

  if ! $USE_EXISTING_DIR; then
    printf '    %s\n' "cd ${PROJECT_NAME}"
  fi

  if is_on fe_nextjs || is_on fe_vite; then
    printf '    %s\n' "cd client && nvm use && pnpm install"
    printf '    %s\n' "${DIM}(script dev: trong package.json của client/ — chạy sau khi cần, không bắt buộc ngay)${RST}"
  else
    printf '    %s\n' "${DIM}Frontend: bỏ qua — không tạo thư mục client/ (theo checklist).${RST}"
  fi
  if is_on be_express; then
    printf '    %s\n' "cd ${SERVER_APP} && nvm use && pnpm install"
    printf '    %s\n' "${DIM}(script dev: trong package.json của ${SERVER_APP}/)${RST}"
    if is_on be_pkg_swagger; then
      printf '    %s\n' "${DIM}Swagger UI (khi chạy app-server): /api-docs${RST}"
    fi
  fi
  if is_on be_fastapi; then
    printf '    %s\n' "conda activate ${FASTAPI_CONDA_ENV_NAME}"
    printf '    %s\n' "cd ${SERVER_AI} && uvicorn app.main:app --reload --port 8000"
    printf '    %s\n' "${DIM}(pip install đã chạy khi bootstrap; chạy lại \`pip install -r requirements.txt\` nếu đổi deps — API docs tại /docs)${RST}"
  fi
  if needs_docker; then
    printf '    %s\n' "docker compose up -d"
  fi

  if [[ -n "$GIT_REMOTE_URL" ]]; then
    printf '    %s\n' "git remote -v   # origin should be set"
    printf '    %s\n' "git add . && git commit -m \"Initial scaffold\" && git push -u origin main"
    printf '    %s\n' "${DIM}(use your default branch name if not main)${RST}"
  fi

  printf '\n'
}

# Đợi Enter để terminal không đóng ngay (Cursor / IDE thường không gắn stdin vào TTY).
pause_bootstrap_exit() {
  bootstrap_read_enter "Nhấn Enter để kết thúc phiên bootstrap…"
}

# =============================================================================
# 15. SELFTEST (env: BOOTSTRAP_SELFTEST_CHECKLIST=1 or BOOTSTRAP_SELFTEST_RENDER=1)
# =============================================================================
selftest_checklist_toggle() {
  TTY_DEV=""
  UI_OUT=/dev/stdout
  PROJECT_NAME=test
  init_checklist
  local idx_next idx_skip j
  idx_next=""
  idx_skip=""
  for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
    [[ "${ITEM_ID[$j]}" == "fe_nextjs" ]] && idx_next=$j
    [[ "${ITEM_ID[$j]}" == "fe_skip" ]] && idx_skip=$j
  done
  if [[ -z "$idx_next" || -z "$idx_skip" ]]; then
    echo "selftest: fe_nextjs/fe_skip indices not found" >&2
    return 1
  fi
  init_cursor
  if [[ "$CURSOR_POS" != "$idx_next" ]]; then
    echo "selftest: CURSOR_POS=$CURSOR_POS expected $idx_next (first selectable)" >&2
    return 1
  fi
  if [[ "${ITEM_SEL[$idx_skip]}" != "on" ]]; then
    echo "selftest: expected Skip Frontend default on" >&2
    return 1
  fi
  toggle "$CURSOR_POS"
  if [[ "${ITEM_SEL[$idx_next]}" != "on" ]]; then
    echo "selftest: after Space-toggle Next.js should be on" >&2
    return 1
  fi
  if [[ "${ITEM_SEL[$idx_skip]}" != "off" ]]; then
    echo "selftest: after toggle Skip should be off" >&2
    return 1
  fi
  echo "OK selftest_checklist_toggle"
  return 0
}

selftest_render_nextjs_selected() {
  TTY_DEV=""
  local out j idx_next idx_skip
  out="$(mktemp "${TMPDIR:-/tmp}/bootstrapping_render.XXXXXX")" || return 1
  PROJECT_NAME=test
  init_checklist
  idx_next=""
  idx_skip=""
  for (( j=0; j<${#ITEM_ID[@]}; j++ )); do
    [[ "${ITEM_ID[$j]}" == "fe_nextjs" ]] && idx_next=$j
    [[ "${ITEM_ID[$j]}" == "fe_skip" ]] && idx_skip=$j
  done
  if [[ -z "$idx_next" || -z "$idx_skip" ]]; then
    rm -f "$out"
    echo "selftest render: indices" >&2
    return 1
  fi
  CURSOR_POS=$idx_next
  toggle "$idx_next"
  export COLUMNS=120 LINES=40
  UI_OUT=$out
  term_refresh_size
  render_checklist
  if command -v python3 &>/dev/null; then
    python3 -c "
import pathlib, sys
p = pathlib.Path(sys.argv[1])
t = p.read_text(encoding='utf-8', errors='replace')
if 'Next.js' not in t or 'Skip Frontend' not in t:
    sys.exit('missing Next.js or Skip Frontend label')
if '\u25cf' not in t or '\u25cb' not in t:
    sys.exit('missing ● or ○ in rendered output')
next_on = any(('Next.js' in ln and '\u25cf' in ln) for ln in t.splitlines())
skip_off = any(('Skip Frontend' in ln and '\u25cb' in ln) for ln in t.splitlines())
if not next_on:
    sys.exit('Next.js line should show ● when selected')
if not skip_off:
    sys.exit('Skip Frontend line should show ○ when unselected')
sys.exit(0)
" "$out" || { echo "selftest_render: python check failed" >&2; rm -f "$out"; return 1; }
  else
    if ! LC_ALL=C.UTF-8 grep -Fq "Next.js" "$out" || ! LC_ALL=C.UTF-8 grep -Fq $'●' "$out"; then
      echo "selftest_render: grep check failed (install python3 for stricter check)" >&2
      rm -f "$out"
      return 1
    fi
  fi
  rm -f "$out"
  echo "OK selftest_render_nextjs_selected"
  return 0
}

# =============================================================================
# 16. MAIN
# =============================================================================
main() {
  (( BASH_VERSINFO[0] >= 4 )) || die "Bash 4+ required (current: ${BASH_VERSION})"

  # When stdin & stdout are the same interactive TTY, use them only. Always opening
  # /dev/tty for read while writing to the same screen can break Space/toggle on some Linux terminals.
  TTY_DEV=""
  UI_OUT=/dev/stdout
  local _fd0 _fd1
  _fd0=$(readlink -f /proc/self/fd/0 2>/dev/null || true)
  _fd1=$(readlink -f /proc/self/fd/1 2>/dev/null || true)
  if [[ -t 0 && -t 1 ]]; then
    if [[ -n "$_fd0" && -n "$_fd1" && "$_fd0" != "$_fd1" ]]; then
      TTY_DEV=/dev/tty
      UI_OUT=/dev/tty
    fi
  elif [[ -c /dev/tty && -r /dev/tty && -w /dev/tty ]]; then
    TTY_DEV=/dev/tty
    UI_OUT=/dev/tty
  fi

  save_term
  trap cleanup EXIT INT TERM

  show_welcome
  init_checklist
  init_fe_deps_checklist
  init_be_node_deps_checklist
  init_be_py_deps_checklist

  local done=false
  while ! $done; do
    checklist_loop

    # Checklist 2: FE dependencies (only if a frontend framework was selected)
    if is_on fe_nextjs || is_on fe_vite; then
      if ! fe_deps_checklist_loop; then
        # q pressed → back to checklist 1
        continue
      fi
    fi

    if is_on be_express; then
      if ! be_node_deps_checklist_loop; then
        continue
      fi
    fi
    if is_on be_fastapi; then
      if ! be_py_deps_checklist_loop; then
        continue
      fi
    fi

    if is_on be_fastapi; then
      if ! prompt_fastapi_conda; then
        continue
      fi
    fi

    while true; do
      prompt_git_remote || { printf '\n'; continue 2; }
      prompt_cursor_rules_repo || { printf '\n'; continue 2; }
      break
    done

    if ! check_reqs; then
      continue
    fi

    summary_loop
    local action="${SUMMARY_LOOP_RESULT:-}"
    case "$action" in
      confirm) done=true ;;
      edit)    continue ;;
      quit)    clear_screen_full; printf '\n  %s\n' "${DIM}Đã hủy tại màn tóm tắt.${RST}"; bootstrap_read_enter "Nhấn Enter để đóng cửa sổ terminal…"; exit 0 ;;
      *)       printf '  %s\n' "${FG_YELLOW}WARN: không nhận được lựa chọn từ màn tóm tắt — quay lại checklist.${RST}"; continue ;;
    esac
  done

  execute_scaffold
  show_done
  pause_bootstrap_exit
}

(( BASH_VERSINFO[0] >= 4 )) || { echo "Bash 4+ required (current: ${BASH_VERSION})" >&2; exit 1; }

if [[ "${BOOTSTRAP_SELFTEST_CHECKLIST:-}" == 1 ]]; then
  selftest_checklist_toggle || exit 1
  exit 0
fi
if [[ "${BOOTSTRAP_SELFTEST_RENDER:-}" == 1 ]]; then
  selftest_render_nextjs_selected || exit 1
  exit 0
fi

main "$@"
