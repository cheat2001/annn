//! The complete surface the interface can call. Keep these thin: validate,
//! delegate, return. New commands must also be listed in `build.rs` and allowed
//! in `capabilities/default.json`.

pub mod app;
pub mod library;
pub mod reading;
