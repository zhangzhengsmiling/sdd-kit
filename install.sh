#!/usr/bin/env bash
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OPENCODE_DIR="${HOME}/.config/opencode"
CLAUDE_DIR="${HOME}/.claude"
BIN_DIR="${HOME}/.local/bin"
UNINSTALL=0
if [[ "${1:-}" == "--uninstall" ]]; then
  UNINSTALL=1
fi

link() {
  local target="$1"
  local linkpath="$2"
  if [[ "$UNINSTALL" == "1" ]]; then
    rm -f "$linkpath"
    return
  fi
  mkdir -p "$(dirname "$linkpath")"
  ln -sfn "$target" "$linkpath"
}

remove_owned_symlink() {
  local linkpath="$1"
  if [[ -L "$linkpath" ]]; then
    case "$(readlink "$linkpath")" in
      "${REPO_DIR}"/*) rm -f "$linkpath" ;;
    esac
  fi
}

remove_owned_symlink "${OPENCODE_DIR}/skills/sdd"
remove_owned_symlink "${CLAUDE_DIR}/skills/sdd"
link "${REPO_DIR}/skills/sdd-flow" "${OPENCODE_DIR}/skills/sdd-flow"
link "${REPO_DIR}/skills/sdd-testing" "${OPENCODE_DIR}/skills/sdd-testing"
link "${REPO_DIR}/skills/sdd-flow" "${CLAUDE_DIR}/skills/sdd-flow"
link "${REPO_DIR}/skills/sdd-testing" "${CLAUDE_DIR}/skills/sdd-testing"
link "${REPO_DIR}/commands/sdd.md" "${OPENCODE_DIR}/command/sdd.md"
link "${REPO_DIR}/commands/sdd-status.md" "${OPENCODE_DIR}/command/sdd-status.md"
link "${REPO_DIR}/commands/sdd.md" "${CLAUDE_DIR}/commands/sdd.md"
link "${REPO_DIR}/commands/sdd-status.md" "${CLAUDE_DIR}/commands/sdd-status.md"

if [[ "$UNINSTALL" == "1" ]]; then
  rm -f "${BIN_DIR}/sdd"
  echo "sdd-kit uninstalled"
else
  chmod +x "${REPO_DIR}/bin/sdd.mjs"
  link "${REPO_DIR}/bin/sdd.mjs" "${BIN_DIR}/sdd"
  echo "sdd-kit installed for opencode and Claude Code"
  echo "ensure ${BIN_DIR} is in PATH"
fi
