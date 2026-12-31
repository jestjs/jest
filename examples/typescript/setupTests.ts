// Copyright (c) Meta Platforms, Inc. and affiliates.

// https://react.dev/reference/react/act#error-the-current-testing-environment-is-not-configured-to-support-act
Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
