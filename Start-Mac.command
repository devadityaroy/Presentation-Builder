#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
python3.12 start.py || { echo 'Check the setup guide in README.md.'; read -k 1; }
