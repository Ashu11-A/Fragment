use std::{env, error::Error, fs, path::Path};

use typify::{TypeSpace, TypeSpaceSettings};

const SCHEMA: &str = "../../packages/protocol/schema/daemon.json";

fn main() -> Result<(), Box<dyn Error>> {
	println!("cargo:rerun-if-changed={SCHEMA}");
	let schema =
		serde_json::from_str::<schemars::schema::RootSchema>(&fs::read_to_string(SCHEMA)?)?;
	let mut types = TypeSpace::new(&TypeSpaceSettings::default());
	types.add_root_schema(schema)?;
	let code = prettyplease::unparse(&syn::parse2(types.to_stream()?)?);
	fs::write(Path::new(&env::var("OUT_DIR")?).join("protocol.rs"), code)?;
	Ok(())
}
