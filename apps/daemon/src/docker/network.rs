use std::{net::Ipv4Addr, num::NonZeroU64};

use anyhow::{Context, Result, bail};
use bollard::{
	errors::Error,
	models::{Ipam, IpamConfig, NetworkCreateRequest},
};

use super::{Docker, name, unless};

/// 198.18.0.0/15, reserved for tests of network devices: neither Docker nor a local network uses it.
/// The default ranges of Docker end at about 31 networks, far fewer than the bots of a node.
const RANGE: Ipv4Addr = Ipv4Addr::new(198, 18, 0, 0);
const RANGE_PREFIX: u32 = 15;
const SUBNET_PREFIX: u32 = 28;
const SUBNETS: u64 = 1 << (SUBNET_PREFIX - RANGE_PREFIX);

impl Docker {
	/// Creates the network of a bot, if missing, in the first free subnet from the one of its id.
	pub(super) async fn create_network(&self, bot: NonZeroU64) -> Result<()> {
		for attempt in 0..SUBNETS {
			let index = u32::try_from((bot.get() % SUBNETS + attempt) % SUBNETS)?;
			let address = Ipv4Addr::from_bits(RANGE.to_bits() + (index << (32 - SUBNET_PREFIX)));
			let creation = self.client.create_network(NetworkCreateRequest {
				name: name(bot),
				ipam: Some(Ipam {
					config: Some(vec![IpamConfig {
						subnet: Some(format!("{address}/{SUBNET_PREFIX}")),
						..Default::default()
					}]),
					..Default::default()
				}),
				..Default::default()
			});
			match creation.await {
				Err(error) if is_overlap(&error) => {}
				outcome => return unless(409, outcome).context("Não foi possível criar a rede"),
			}
		}
		bail!("Não há sub-rede livre para o bot em {RANGE}/{RANGE_PREFIX}")
	}
}

/// Docker has no status only for a subnet in use: the message tells it from the other refusals.
fn is_overlap(error: &Error) -> bool {
	matches!(error, Error::DockerResponseServerError { message, .. } if message.contains("overlaps"))
}
