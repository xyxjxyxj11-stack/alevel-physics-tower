#!/bin/zsh
set -e
cd "$(dirname "$0")"
# This release of Pixelorama does not register a .pxo file association on macOS.
open -a Pixelorama "$PWD/physics-cards.pxo" "$PWD/physics-crew.pxo"
