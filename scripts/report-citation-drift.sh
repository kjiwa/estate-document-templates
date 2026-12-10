#!/bin/sh
set -eu

readonly PROGRAM="${0##*/}"
readonly LABEL="citation-drift"
readonly TITLE="Cited Washington statutes changed"

_usage() {
  printf 'usage: %s <report-file>\n' "$PROGRAM" >&2
}

_require_inputs() {
  if ! command -v gh >/dev/null 2>&1; then
    printf '%s: gh is required but not installed\n' "$PROGRAM" >&2
    exit 1
  fi
  if [ ! -f "$1" ]; then
    printf '%s: report not found: %s\n' "$PROGRAM" "$1" >&2
    exit 1
  fi
}

_ensure_label() {
  gh label create "$LABEL" --force \
    --description "A cited statute changed or could not be checked" \
    --color D93F0B
}

_find_open_issue() {
  gh issue list --label "$LABEL" --state open --limit 1 \
    --json number --jq '.[].number'
}

_publish_report() {
  _publish_report_file="$1"
  _publish_report_issue=$(_find_open_issue) || exit 1
  if [ -n "$_publish_report_issue" ]; then
    gh issue comment "$_publish_report_issue" --body-file "$_publish_report_file"
  else
    gh issue create --title "$TITLE" --label "$LABEL" \
      --body-file "$_publish_report_file"
  fi
}

main() {
  if [ "$#" -ne 1 ]; then
    _usage
    exit 2
  fi
  _require_inputs "$1"
  _ensure_label
  _publish_report "$1"
}

main "$@"
