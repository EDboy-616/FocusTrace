use std::{env, fs, path::PathBuf, process::Command};

fn main() {
    for file in [
        "shared/contracts/summary.cjs",
        "design/comparison.js",
        "design/sample.js",
    ] {
        println!("cargo:rerun-if-changed=../../{file}");
    }
    // Only build-time demo data. Never launch Node while measuring cold startup.
    let fixture = Command::new("node")
        .args([
            "-p",
            "JSON.stringify(require('../../shared/contracts/summary.cjs').example())",
        ])
        .output()
        .expect("Node is required to build the QA fixture");
    assert!(fixture.status.success(), "Failed to generate demo summary");
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("summary.json"),
        fixture.stdout,
    )
    .unwrap();
}
