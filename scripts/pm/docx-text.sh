#!/usr/bin/env bash
# Print the plain text of a Word (.docx) file, one paragraph per line.
# Used by the Project Manager agent to read vision documents.
# Usage: bash scripts/pm/docx-text.sh "path/to/file.docx"
set -euo pipefail
f="$1"
unzip -p "$f" word/document.xml \
  | sed -e 's#</w:p>#\n#g' -e 's#<w:tab/># #g' -e 's#<[^>]*>##g' \
  | sed -e 's/&amp;/\&/g' -e 's/&lt;/</g' -e 's/&gt;/>/g' -e "s/&apos;/'/g" -e 's/&quot;/"/g' \
  | grep -v '^[[:space:]]*$'
