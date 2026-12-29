//! Files the reader pointed at themselves since ANNN started, in the system's file dialog
//! or by dropping them on the window. The interface may only name these, so nothing running
//! in the window can choose which files are read or which programs are run.

use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
};

#[derive(Default)]
pub struct Picked(Mutex<HashSet<PathBuf>>);

impl Picked {
    pub fn add(&self, paths: &[PathBuf]) {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .extend(paths.iter().cloned());
    }

    pub fn has(&self, path: &Path) -> bool {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .contains(path)
    }
}

/// Kept apart, so that picking a book never makes it a program.
#[derive(Default)]
pub struct Books(pub Picked);

#[derive(Default)]
pub struct Programs(pub Picked);
