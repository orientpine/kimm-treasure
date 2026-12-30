#!/usr/bin/env bash
# Puts the trial with races among friends beside the other one, with its own folder, process and records. Does not touch the funnel.
exec env KART_TRIAL_NAME=kimm-duel-test KART_TRIAL_PORT=8842 bash "$(dirname "$0")/kart-test.sh"
