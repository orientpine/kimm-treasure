#!/usr/bin/env bash
# Puts the trial with races among friends beside the other one, with its own folder, process and records. Does not touch the funnel.
exec env NAME=kimm-duel-test PORT=8842 bash "$(dirname "$0")/kart-test.sh"
