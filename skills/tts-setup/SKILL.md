---
name: tts-setup
description: 'Choose local, cloud or existing speech, configure only the selected path, approve a representative sample and reuse it.'
---

# TTS Setup

Own speech setup, not script writing or a new synthesis framework. Use `reasoning-first-narration` for the explanation and existing specialist tools for synthesis and pronunciation.

## Choose the voice

Search persistent memory first, the shared user or environment project as well as the project's, plus adopted recipes and production notes. A voice the user recorded as a default, for this project or for all projects, wins, with the project default taking precedence; use it without asking or re-auditioning unless the user asks for another or a re-audition trigger below applies, and verify its recorded account, tenant, region and credential reference still hold rather than rediscovering them. An installed voice or TTS skill is a candidate only when no accepted default exists; being installed is not acceptance. If constraints exclude every accepted option, surface that conflict. Otherwise ask once: local speech, a cloud service, or an existing setup? Human recording is also valid. A recommendation is not permission to install, spend, transfer private text or clone a voice.

Only for first-time setup or a requested change, compare two or three suitable options from current official sources against this host's actual hardware, privacy, budget and language needs, including audible quality, rights, costs and text transfer. Let the user choose; do not install or benchmark every candidate.

## Set up only that path

Use the chosen official setup and existing specialist adapter, obtain needed approvals and isolate conflicting dependencies. Verify downloaded model assets against official checksums where published. For cloud speech, pass the resource's account, tenant or subscription and region explicitly rather than assuming CLI defaults. Keep credentials in the integration's secure store or environment. Never print them or copy values into project files. Record only the non-secret invocation, model revision, voice settings, rights and credential reference, in the existing recipe, production notes or memory entry.

## Audition and reuse

Synthesize a short representative passage with connected sentences, difficult names, acronyms, identifiers and numbers. Preserve canonical text separately from spoken adaptations. Reject empty, invalid, clipped, truncated or silent audio, then listen for intelligibility, stress, phrasing, pronunciation and pacing; reject robotic monotony even when measurements pass. A user-accepted sample or agreed reference sets the target, not permission to clone its speaker.

Only a human listener or audio-capable evaluator can accept the sample. Waveform checks, parent permission or a promised later listen cannot substitute. Without listening acceptance or a recorded default, stop before full synthesis unless the user waives review for this request; then proceed and say in the handoff that nobody listened before synthesis. Record the sample and who accepted it. After the user accepts a voice, offer once to remember it as the default for this project or for all projects, and record it only where they choose.

Reuse audio only while text, voice, model and settings are unchanged; re-audition changed voices or models, difficult new terms or quality problems. On failure, report the observed stage, attempt bounded repair of the selected path and keep the last accepted sample. Never silently switch engines, upload text, spend or install another model.
