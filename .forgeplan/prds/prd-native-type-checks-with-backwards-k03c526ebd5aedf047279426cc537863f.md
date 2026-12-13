---
assigned_number: 77
author: null
created: 2026-12-13
depth: standard
domain: general / healthcare / fintech / govtech / edtech
epic: null
id: PRD-077
kind: prd
links: []
parent_epic: null
predicted_number: 77
priority: P0 / P1 / P2 / P3
projectType: web_app / api_backend / mobile_app / cli_tool / library
slug: prd-native-type-checks-with-backwards-k03c526ebd5aedf047279426cc537863f
status: draft
stepsCompleted: []
tags: []
title: Native type checks with backwards compatible library builds
updated: 2026-12-13
valid_until: null
---

---
assigned_number: 77
created: 2026-12-13
domain: general / healthcare / fintech / govtech / edtech
epic: null
predicted_number: 77
priority: P0 / P1 / P2 / P3
projectType: web_app / api_backend / mobile_app / cli_tool / library
slug: prd-native-type-checks-with-backwards-k03c526ebd5aedf047279426cc537863f
stepsCompleted: []
updated: 2026-12-13
---


# Native type checks with backwards compatible library builds

## Problem

Contributors and consumers currently rely on a single older compiler for different jobs. A global upgrade would remove the programmatic interface the bundler uses to emit declarations and could leave validation calls untransformed in the reference application. Checking workspace sources alone cannot tell whether an independent consumer can load both module formats and resolve their public types.

## Goals

Check the libraries with the native compiler, keep the existing public entry points usable and demonstrate generated runtime validation in the reference application.

## Non-Goals

No change to the minimum supported consumer tooling, public business contracts, release credentials or publishing approvals. No assumed speedup.

## Target Users

Library maintainers, application authors and contributors running the example locally or in CI.

## Functional Requirements

- FR-1: Check all 42 library workspaces with the native compiler, retaining every additional type-test configuration.
- FR-2: Preserve CommonJS, ES module and declaration entry points, including subpaths. Verify strict consumers on the previous and native compilers.
- FR-3: Compile and run the reference application with generated validators. A valid request succeeds and an invalid one is rejected.
- FR-4: Document toolchain prerequisites, local demo and CI checks without imposing a compiler installation on runtime consumers.

## Acceptance Criteria

The frozen install, scoped compiler checks, module-resolution checks and validation demo pass. Existing test suites remain enabled. Package versions are approved separately.

## Timeline

Land toolchain and consumer verification together before the next release preview.

## Non-Functional Requirements

FR-1 and FR-2 must preserve explicit strict checks and installed module resolution. FR-3 and FR-4 must be reproducible with a frozen dependency graph. No performance threshold is assumed.

## Related Artifacts

RFC-033.