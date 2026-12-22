# AirDrop for Windows — feasibility work

Goal: send and receive files using the iPhone's built-in AirDrop interface.

Selected direction: **fully native Windows research**. The Linux bridge below
is retained as an assessed alternative, not the selected implementation.

This workspace currently contains a read-only hardware diagnostic and a port
assessment. **There is no working Windows AirDrop implementation yet.**

## What the supplied project provides

[omdrop-owl](https://github.com/t4t5/omdrop-owl) supplies a Linux radio backend for
omdrop. The supplied ZIP contains Linux helpers, packaging, hardware profiles,
and seven OWL patches; its build scripts fetch additional pinned dependencies.
It is not a complete application or a portable Windows backend.

The radio uses Apple Wireless Direct Link (AWDL). OWL needs raw Wi-Fi frame
reception and injection, channel control, and integration with an IPv6 network
interface. The Linux helper also manages monitor/ad-hoc interfaces and the
station connection. A Windows UI cannot replace these requirements.

## Findings on this PC, October 11, 2026

- Wi-Fi: Intel Wi-Fi 6E AX211 160MHz.
- Windows driver: Intel 23.170.0.1, dated September 9, 2025.
- WLAN AutoConfig was running.
- Npcap service and its standard native DLL/helper were not found.
- No .NET SDK was listed by `dotnet --list-sdks`; a runtime installation exists.
- `netsh wlan show wirelesscapabilities` reports network monitor mode,
  promiscuous mode, and IBSS as unsupported on the installed driver.
- The same query reports action-frame support and Wi-Fi Direct support. Neither
  proves arbitrary AWDL frame injection or compatibility with AirDrop.

The native diagnostic ran successfully with elevated access. It saved its
inventory to `hardware-report.json` (excluded from Git). See the
[native research decision and experiment gates](docs/native-windows-research.md).

The upstream project lists AX211 as tested **under Linux**, using an exclusive
mode that interrupts normal Wi-Fi while discoverable. That result does not
establish equivalent capabilities in Intel's Windows driver. We have not
tested this PC's raw transmission, active ACK behavior, or iPhone transfers.
Intel's own Windows support statement says monitor mode and packet injection
are unsupported. The local capability report confirms the monitor-mode and
IBSS blockers for this driver version.

Npcap documents raw 802.11 capture, but its raw Wi-Fi injection tracking issue
remains open. Capture support and Ethernet packet injection are insufficient
evidence that arbitrary AWDL frames can be transmitted on air.

## Repeat the inventory

Run from this directory in PowerShell:

```powershell
.\tools\Probe-AirDrop.ps1
```

Optionally save JSON to an existing directory:

```powershell
.\tools\Probe-AirDrop.ps1 -OutputPath .\hardware-report.json
```

If adapter enumeration is denied, run PowerShell as Administrator. The script
does not change the radio, install drivers, collect SSIDs/MAC addresses, or
capture traffic. It deliberately reports AWDL as unimplemented, regardless of
whether capture software is installed.
It also runs the read-only native `netsh` capability query, retains raw output,
and extracts recognized English capability labels. Other languages require
manual review of the raw output.

## Implementation paths

### Windows application with a Linux radio bridge

A separate Linux machine, or a Linux VM with an appropriate Wi-Fi adapter
passed directly through, runs the experimental AWDL backend. A Windows app
controls that backend and exchanges transfer files through an authenticated
connection. The iPhone communicates with the bridge over real AirDrop.

This is an engineering proposal, not a verified configuration. The first gate
is a successful discovery and small-file transfer in both directions between
the selected Linux radio and the actual iPhone. Then build the bridge API and
Windows UI. Do not assume the internal AX211 can be passed to WSL or a VM;
ordinary WSL networking does not expose the raw radio OWL requires.

### Native Windows radio research

First establish a driver/hardware combination that can receive and transmit
unaltered AWDL action and data frames, control the radio channel, and handle
unicast ACKs. Validate transmission with a second radio: a successful send API
return or a local capture does not prove a frame was transmitted over the air.

Only after that gate passes:

1. Port OWL's platform I/O, timing/event integration, and network setup.
2. Connect AWDL IPv6 traffic to a Windows virtual interface or a suitable
   user-space network stack; implement scoped addressing and neighbor handling.
3. Implement discovery/advertising and the AirDrop transfer protocol.
4. Verify on the target iPhone/iOS, then build accept/reject, transfer progress,
   destination selection, and a Windows tray interface.

Potentially this requires adapter-specific firmware or driver development,
including signed driver distribution. No compatible Windows backend has been
established by the evidence reviewed here. This path cannot currently be
promised as an installable app for the AX211.

## Sources and reuse

- [omdrop-owl hardware and implementation](https://github.com/t4t5/omdrop-owl)
- [OWL requirements and platform boundaries](https://github.com/seemoo-lab/owl#requirements)
- [OpenDrop requirements](https://github.com/seemoo-lab/opendrop#requirements)
- [Npcap raw Wi-Fi capture](https://npcap.com/guide/npcap-devguide.html#npcap-feature-dot11)
- [Npcap raw Wi-Fi injection tracking issue](https://github.com/nmap/npcap/issues/85)
- [Intel Windows monitor mode and injection support](https://community.intel.com/t5/Wireless/supporting-monitor-mode-and-packet-injection/td-p/1414460)

The ZIP was inspected as source material; its scripts were not executed. No
upstream implementation has been copied into this workspace. OWL and OpenDrop
publish GPL-3.0 licenses; review the exact dependencies, patches, and applicable
license obligations before incorporating or distributing them.
