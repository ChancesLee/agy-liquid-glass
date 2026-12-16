#!/usr/bin/env sh
set -eu

VANTAGE_REPO_URL="${VANTAGE_REPO_URL:-https://gitee.com/lee4cloud/agy-liquid-glass.git}"
VANTAGE_REF="${VANTAGE_REF:-main}"
VANTAGE_ARCHIVE_URL="${VANTAGE_ARCHIVE_URL:-}"

ACTION="install"
DISABLE_POWERTOOLS=0
RESTORE_POWERTOOLS=0

print_usage() {
  cat <<'EOF'
Vantage 一键安装/卸载脚本

用法:
  install.sh [选项]

选项:
  --disable-powertools   安装时停用旧版 agy-powertools（默认保留）
  --uninstall            卸载 Vantage 插件并恢复配置
  --restore-powertools   配合 --uninstall 使用，恢复旧版 agy-powertools
  -h, --help             显示帮助信息

环境变量:
  VANTAGE_REPO_URL       覆盖默认仓库地址
  VANTAGE_REF            覆盖分支或标签（默认: main）
  VANTAGE_ARCHIVE_URL    直接指定 .tar.gz / .zip 源码包地址
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --uninstall)
      ACTION="uninstall"
      ;;
    --disable-powertools)
      DISABLE_POWERTOOLS=1
      ;;
    --restore-powertools)
      RESTORE_POWERTOOLS=1
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    *)
      printf '错误: 未知参数 "%s"\n\n' "$1" >&2
      print_usage >&2
      exit 1
      ;;
  esac
  shift
done

if ! command -v node >/dev/null 2>&1; then
  printf '错误: 未检测到 Node.js。Vantage 需要 Node.js >= 22.13。\n' >&2
  printf '请先安装 Node.js 22.13+ 并确保 node 在系统 PATH 中: https://nodejs.org/\n' >&2
  exit 1
fi

if ! node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)"; then
  NODE_VER="$(node -v 2>/dev/null || printf 'unknown')"
  printf '错误: 当前 Node.js 版本为 %s，Vantage 需要 >= 22.13。\n' "$NODE_VER" >&2
  printf '请升级 Node.js 后重试: https://nodejs.org/\n' >&2
  exit 1
fi

TMP_DIR="$(mktemp -d 2>/dev/null || mktemp -d -t vantage)"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT INT TERM

download_file() {
  url="$1"
  out="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$url" -o "$out"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$out" "$url"
  else
    printf '错误: 下载源码包需要 curl 或 wget。\n' >&2
    return 1
  fi
}

extract_archive() {
  archive_url="$1"
  archive_file="$2"
  dest_dir="$3"
  clean_url="${archive_url%%\?*}"
  clean_url="${clean_url%%#*}"
  mkdir -p "$dest_dir"

  case "$clean_url" in
    *.zip)
      if ! command -v unzip >/dev/null 2>&1; then
        printf '错误: 解压 .zip 需要 unzip 命令。\n' >&2
        return 1
      fi
      unzip -q "$archive_file" -d "$dest_dir"
      ;;
    *)
      tar -xzf "$archive_file" -C "$dest_dir"
      ;;
  esac
}

find_src_dir() {
  base_dir="$1"
  if [ -f "$base_dir/scripts/install.mjs" ]; then
    printf '%s\n' "$base_dir"
    return 0
  fi
  for entry in "$base_dir"/*; do
    if [ -d "$entry" ] && [ -f "$entry/scripts/install.mjs" ]; then
      printf '%s\n' "$entry"
      return 0
    fi
  done
  return 1
}

SRC_DIR=""

if [ -n "$VANTAGE_ARCHIVE_URL" ]; then
  printf '正在下载源码包: %s\n' "$VANTAGE_ARCHIVE_URL"
  ARCHIVE_FILE="$TMP_DIR/source.archive"
  EXTRACT_DIR="$TMP_DIR/extract"
  download_file "$VANTAGE_ARCHIVE_URL" "$ARCHIVE_FILE"
  extract_archive "$VANTAGE_ARCHIVE_URL" "$ARCHIVE_FILE" "$EXTRACT_DIR"
  SRC_DIR="$(find_src_dir "$EXTRACT_DIR" || true)"
elif command -v git >/dev/null 2>&1; then
  printf '正在拉取 Vantage (%s)...\n' "$VANTAGE_REF"
  REPO_DIR="$TMP_DIR/repo"
  if ! GIT_TERMINAL_PROMPT=0 git clone --depth 1 --branch "$VANTAGE_REF" "$VANTAGE_REPO_URL" "$REPO_DIR"; then
    printf '错误: git clone 失败。请检查网络连接，或确认仓库已设为公开访问。\n' >&2
    exit 1
  fi
  SRC_DIR="$REPO_DIR"
else
  case "$VANTAGE_REPO_URL" in
    https://github.com/*|http://github.com/*)
      GH_PATH="${VANTAGE_REPO_URL#http*://github.com/}"
      GH_PATH="${GH_PATH%.git}"
      GH_PATH="${GH_PATH%/}"
      GH_ARCHIVE="https://github.com/${GH_PATH}/archive/refs/heads/${VANTAGE_REF}.tar.gz"
      printf '未检测到 Git，正在从 GitHub 下载源码包...\n'
      ARCHIVE_FILE="$TMP_DIR/source.tar.gz"
      EXTRACT_DIR="$TMP_DIR/extract"
      download_file "$GH_ARCHIVE" "$ARCHIVE_FILE"
      extract_archive "$GH_ARCHIVE" "$ARCHIVE_FILE" "$EXTRACT_DIR"
      SRC_DIR="$(find_src_dir "$EXTRACT_DIR" || true)"
      ;;
    *)
      printf '错误: 未检测到 Git，无法从 Gitee 一键拉取代码。\n' >&2
      printf '请先安装 Git 后重试，或手动下载仓库压缩包并在解压目录运行: node scripts/install.mjs\n' >&2
      exit 1
      ;;
  esac
fi

if [ -z "$SRC_DIR" ] || [ ! -f "$SRC_DIR/scripts/install.mjs" ]; then
  printf '错误: 在拉取的源码中未找到 scripts/install.mjs。\n' >&2
  exit 1
fi

if [ "$ACTION" = "uninstall" ]; then
  if [ "$RESTORE_POWERTOOLS" -eq 1 ]; then
    node "$SRC_DIR/scripts/uninstall.mjs" --restore-powertools
  else
    node "$SRC_DIR/scripts/uninstall.mjs"
  fi
  printf '\n卸载完成，完全退出并重新打开 Antigravity 即可生效。\n'
else
  if [ "$DISABLE_POWERTOOLS" -eq 1 ]; then
    node "$SRC_DIR/scripts/install.mjs" --disable-powertools
  else
    node "$SRC_DIR/scripts/install.mjs"
  fi
  printf '\n安装完成，请完全退出并重新打开 Antigravity 使插件生效。\n'
fi
