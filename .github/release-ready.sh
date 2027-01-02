#!/usr/bin/env bash
# The page is public before the first release and says so. A release may not carry those lines.
set -euo pipefail

cd "${1:-.}"
title=
if [ -f "${GITHUB_EVENT_PATH-}" ]; then
  title=$(jq -r '.pull_request.title // .head_commit.message // ""' "$GITHUB_EVENT_PATH")
fi
if [ "${GITHUB_REF_TYPE-}" != tag ] && [[ ${GITHUB_HEAD_REF-} != release-v* ]] && [[ $title != 'Release v'* ]]; then
  exit 0
fi

status=0
found=$(grep -niwE 'trial|not released|not yet released|unreleased' README.md index.html 404.html docs/*.md src/*.css) || status=$?
case $status in
  0)
    echo "release-ready: a release cannot keep these lines:" >&2
    echo "$found" >&2
    exit 1
    ;;
  1) ;;
  *)
    echo "release-ready: a file could not be read" >&2
    exit "$status"
    ;;
esac
