# Native Windows AWDL research

Assessed October 11, 2026. Target: this PC's Intel AX211 with Intel Windows
driver 23.170.0.1. The user selected a fully native Windows implementation.

## Decision from the first hardware gate

**The installed driver does not expose the monitor mode required by the OWL
design. An application-only port using this driver is blocked.**

This is a finding about this driver and the existing architecture, not proof
that every possible native Windows design is impossible. No AirDrop discovery
or transfer has been demonstrated on Windows in this workspace.

The repeatable probe is `tools/Probe-AirDrop.ps1`. It invokes Windows' read-only
capability query and inventories the adapter and driver. We did not switch
radio modes, install a driver, transmit frames, or disconnect Wi-Fi.

| Requirement or lead | Local evidence | Interpretation |
| --- | --- | --- |
| Network monitor mode | Not supported | Current driver cannot provide OWL's required radio path as-is |
| IBSS/ad-hoc | Not supported | The supplied Linux Intel workaround cannot be reproduced through the reported Windows capability |
| Promiscuous mode | Not supported | No supported promiscuous path reported |
| Action frames | Supported | Worth investigating at driver level; not proof that AWDL category/subtype/content is accepted |
| Wi-Fi Direct | Supported | Does not establish AWDL compatibility |
| Raw data frame injection | Not tested | Vendor reports Windows injection unsupported; no replacement driver demonstrated |
| Unicast ACK handling | Not tested | Must be measured on air, including both directions |
| Npcap | Not found | Its installation alone would not resolve raw Wi-Fi injection |

Source: local `netsh wlan show wirelesscapabilities`, supplemented by
[Intel's Windows support statement](https://community.intel.com/t5/Wireless/supporting-monitor-mode-and-packet-injection/td-p/1414460).
The statement is older than the installed driver; the local query provides
the evidence specific to the current configuration.

## Investigate native driver paths before application development

There are two remaining native research candidates:

1. A vendor-supported or custom driver path for the AX211. Establish whether
   its firmware accepts the required management and data transmissions and
   receive filters without a normal AP association. The existing application
   APIs and capability output do not prove such a path exists.
2. A different adapter with a Windows driver whose raw RX, TX, channel control,
   and ACK behavior can actually be demonstrated. A Linux-compatible chipset
   or a Windows monitor-mode claim alone is insufficient. No adapter is
   recommended for purchase on the current evidence.

A generic NDIS filter is a research component, not a way to manufacture a
missing miniport/firmware capability. The sample filter in
[Microsoft's driver samples](https://github.com/microsoft/Windows-driver-samples/tree/main/network/ndis/filter)
can inform architecture, but does not itself implement AWDL or prove AX211
injection.

Windows' [WiFiCx capability structure](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/wificx/ns-wificx-wifi_device_capabilities)
describes action-frame support and whether unknown non-WDI OIDs are forwarded.
That documentation is a research reference, not evidence that this adapter
exposes those controls. The local report identifies WDI, with WiFiCx not
supported by this installed driver.

[Npcap's injection issue](https://github.com/nmap/npcap/issues/85) remains open.
Its documented raw capture support must not be presented as a working AWDL
transmit backend. Nor should Ethernet `pcap_sendpacket` success be treated as
successful raw 802.11 transmission.

## Radio experiment acceptance gates

Use a dedicated adapter/test PC and an independent observer radio when a
candidate driver path exists. Record chipset, hardware revision, driver,
firmware, Windows build, permitted channel, and the exact test configuration.

1. Receive an iPhone's AWDL action frame and identify its original bytes.
2. Transmit a valid AWDL action frame. Confirm it appears over the air on the
   independent observer, with the expected addresses and payload.
3. Exchange AWDL data frames while unassociated with an ordinary AP. Confirm
   unicast delivery/ACK behavior and receiving traffic addressed to us.
4. Demonstrate channel control or a viable fixed-channel strategy within the
   adapter's regulatory limits. Measure scheduling behavior under load.
5. Restore normal adapter operation after a failed or completed session.

The first two gates alone are not enough: AWDL needs a data path as well as
discovery action frames. Do not start the virtual IPv6 interface integration
until the radio gate passes. Existing OWL protocol code can then inform the
port, subject to its license.

## Milestones after the radio gate

| Milestone | Evidence required |
| --- | --- |
| AWDL synchronization | Recognized peer, overlapping availability windows, bidirectional data |
| IPv6 integration | Link-local exchange and neighbor handling through the AWDL backend |
| Discovery | Real iPhone AirDrop sheet displays our advertised device |
| Receive | A small file sent from iPhone is accepted and saved intact on Windows |
| Send | An iPhone accepts a file from Windows and receives the same bytes |
| Windows application | Accept/reject, progress, cancellation, destination folder, tray controls |

Later protocol work must target the actual iPhone/iOS release. The supplied
ZIP pins `jedbillyb/owl` at
`832d70f815c3d4a06a02117bf0fc5e868daa1ff0` plus seven patches, and
omdrop-awdl at `534f91a525337951ca19c311e53d333bd6d55100`.
The ZIP's staging scripts fetch those dependencies. Upstream source was
inspected as reference material; no Linux build or setup instructions were
executed and no upstream implementation was copied.

At this point the radio gate is blocked on a supported driver/hardware path.
Building a UI or a Wi-Fi file server would not resolve that gate or satisfy
the built-in AirDrop requirement.
