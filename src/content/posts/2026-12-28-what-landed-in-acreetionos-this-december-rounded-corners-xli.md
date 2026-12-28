---
title: "What Landed in AcreetionOS This December: Rounded Corners, XLibre Boot Fixes, and a Two-Server Build Farm"
description: "A December 2026 update from AcreetionOS: RoundedCorners enabled by default in the Cinnamon editions, XLibre NVIDIA boot and desktop fixes, a distcc build route, and security checks for CVE-2026-31431 and the recent PHP advisories."
pubDate: 2026-12-28T06:49:27.171Z
tags:
  - acreetionos
  - arch linux
  - cinnamon
  - xlibre
  - linux desktop
  - distcc
  - security
  - cve
  - open source
---

## What changed in AcreetionOS this December

December was a good reminder that a desktop distribution is mostly a pile of small, unglamorous fixes held together by a few big build problems. We are still Arch Linux with a Cinnamon desktop, a seven-day update soak, and no telemetry; the high-level version is always on [acreetionos.org](https://acreetionos.org). The work that landed between late November and December 28 touches all three Cinnamon flavours — X11, XLibre, and experimental Wayland — plus the build system that turns our archiso profiles into installable ISOs. Here is what actually changed, with links to the commits and the upstream projects we are leaning on.

## Rounded corners are now the default, not a manual tweak

On December 20 we added the [RoundedCorners@klangman](https://github.com/klangman/CinnamonRoundedCorners) extension to the XLibre, Wayland, and main Cinnamon images and enabled it in the dconf system default (01-acreetionos-cinnamon), so new installs and live sessions start with rounded window corners, borders, and shadows instead of requiring a trip to Cinnamon Spices. The extension is third-party work by Kevin Langman, published on [Cinnamon Spices](https://cinnamon-spices.linuxmint.com/extensions/view/117) and requiring Cinnamon 6.0 or newer; we ship it the same way we already ship CinnamonBurnMyWindows and compiz-windows-effect. The follow-up fix on the XLibre side ([0f14b9bf](https://github.com/AcreetionOS-Code/AcreetionOS-Xlibre/commit/0f14b9bf)) was the important one: postinstall had the extension in the live session, but the install path was not copying it into the installed user's home, which would have left people wondering why the default disappeared on first boot. You can confirm what is enabled with:

    gsettings get org.cinnamon enabled-extensions
    # expect 'RoundedCorners@klangman' in the list

## The XLibre edition got the fixes people actually notice

Three smaller XLibre commits from late November and December are worth calling out. The live initramfs config was missing the kms hook that stock [archiso](https://github.com/archlinux/archiso) profiles include, so DRM video drivers never made it into the live image and NVIDIA machines could boot to a no-signal screen; commit [16dba6ec](https://github.com/AcreetionOS-Code/AcreetionOS-Xlibre/commit/16dba6ecfa24fcfc9364eb474a9fa7515aa005af) adds it after modconf. A December 10 fix ([bdd8174d](https://github.com/AcreetionOS-Code/AcreetionOS-Xlibre/commit/bdd8174d)) repaired the unclickable taskbar and wallpaper handling. And [94cad4d4](https://github.com/AcreetionOS-Code/AcreetionOS-Xlibre/commit/94cad4d42f9f583aa34826334b1bd99ee2aeff0b) removed the 400-line vendored wifi-connection helper and its binary in favour of the packaged wifi-connection from the repos. None of these make a flashy changelog, but they are the difference between a live ISO that boots reliably and one that does not. The initramfs change is a one-liner:

    # airootfs/etc/mkinitcpio.conf.d/archiso.conf
    -HOOKS=(base udev microcode modconf memdisk archiso block filesystems keyboard)
    +HOOKS=(base udev microcode modconf kms memdisk archiso block filesystems keyboard)

If you maintain an archiso profile of your own, check that HOOKS line before blaming the GPU driver.

## ISO builds now spread across two servers with distcc

On the infrastructure side, December 28 brought an opt-in build router, [distcc-route.sh](https://github.com/AcreetionOS-Code/acreetionos/blob/main/distcc-route.sh), that picks between our local builder and the US box, health-checks both (ping, SSH, load per core, temperature, disk swap), and fails closed if neither server is healthy. Both machines run the same acreetionos-builder container image so GCC versions match, and the C wrapper compile is distributed through [distcc](https://github.com/distcc/distcc) — including a reverse SSH tunnel when the US server is building and the local machine is still a healthy distcc peer. The Makefile had to be split into compile and link steps because distcc only distributes -c compilations, and repo sync moved from gzip to zstd. You can see the probe without starting a build:

    ./distcc-route.sh --probe
    # prints the health table and routing decision, then exits

It is an internal tool rather than something installed on your desktop, but it is how we speed up ISO turnaround without loosening the build. The change is in [0b27b406](https://github.com/AcreetionOS-Code/acreetionos/commit/0b27b406dbf494e1a973129c602b30f2e18b9111).

## Security desk: CVE-2026-31431 and the PHP advisories

On the security side, Arch's tracker lists [CVE-2026-31431](https://security.archlinux.org/CVE-2026-31431), a local privilege-escalation flaw in the kernel's algif_aead crypto interface, as fixed in linux 6.19.12-1. Arch also published critical advisories [ASA-202610-1](https://security.archlinux.org/ASA-202610-1) and [ASA-202610-2](https://security.archlinux.org/ASA-202610-2) for PHP, covering [CVE-2026-109618](https://security.archlinux.org/CVE-2026-109618) and [CVE-2026-109619](https://security.archlinux.org/CVE-2026-109619), fixed in PHP 8.5.12 and php-legacy 8.3.36. PHP is not part of a default Cinnamon desktop, but it shows up on development machines and self-hosted stacks; the kernel issue matters on every install. Our seven-day soak protects against regressions, not against forgetting to update, so check what you are actually running:

    pacman -Q linux php php-legacy 2>/dev/null
    uname -r
    # if you are behind the fixed versions, update and reboot:
    sudo pacman -Syu

If a package is still inside the soak window, watch the [Arch security tracker](https://security.archlinux.org/) and the commits linked above rather than forcing a partial upgrade. The source is open at [AcreetionOS-Code](https://github.com/AcreetionOS-Code) — test an ISO, report the weird bugs, and thanks for keeping us honest.
