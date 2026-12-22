#!/bin/bash
# Sourced by Prepare Xcode.command after Xcode and Node checks.
# No Homebrew, administrator access, or modifications to macOS's system Ruby.
RELAY_RUBY_ROOT="$HOME/.relay-build-tools"
RELAY_RUBY_FOLDER="$RELAY_RUBY_ROOT/ruby-3.3.12"
RELAY_RUBY_BUILDER="$RELAY_RUBY_ROOT/ruby-build-20261013"
mkdir -p "$RELAY_RUBY_ROOT"

if [[ ! -x "$RELAY_RUBY_FOLDER/bin/ruby" ]] || ! "$RELAY_RUBY_FOLDER/bin/ruby" -ropenssl -rpsych -e '' >/dev/null 2>&1; then
  printf '\nBuilding a private Ruby 3.3.12 with Xcode’s compiler. This first build can take a while.\n'
  printf 'Progress and compiler output will remain visible. No Homebrew or administrator password is needed.\n'
  printf '%s  %s\n' '9e683b1d8efe337ae27c31f995641e22761af603bb0f783d22c5d2f99252758c' 'vendor/ruby-build-v20261013.tar.gz' | shasum -a 256 -c -
  tar -xzf vendor/ruby-build-v20261013.tar.gz -C "$RELAY_RUBY_ROOT"
  RELAY_RUBY_JOBS="$(sysctl -n hw.ncpu)"
  # Leave memory for Xcode/VMware rather than running eight simultaneous compilers.
  if (( RELAY_RUBY_JOBS > 4 )); then RELAY_RUBY_JOBS=4; fi
  RUBY_BUILD_VENDOR_OPENSSL=1 RUBY_BUILD_SKIP_MIRROR=1 \
    RUBY_BUILD_CACHE_PATH="$RELAY_RUBY_ROOT/cache" \
    RUBY_CONFIGURE_OPTS='--disable-install-doc --disable-yjit --without-gmp' \
    MAKE_OPTS="-j $RELAY_RUBY_JOBS" \
    "$RELAY_RUBY_BUILDER/bin/ruby-build" --verbose "$PWD/scripts/relay-ruby-3.3.12" "$RELAY_RUBY_FOLDER"
fi
export PATH="$RELAY_RUBY_FOLDER/bin:$PATH"
export GEM_HOME="$RELAY_RUBY_FOLDER/lib/ruby/gems/3.3.0"
export GEM_PATH="$GEM_HOME"
ruby --version
ruby -ropenssl -rpsych -e 'puts "Ruby TLS and YAML libraries are ready."'
printf '\nInstalling CocoaPods 1.17.0 into the private Ruby…\n'
gem install cocoapods --version 1.17.0 --no-document
pod --version
