#!/bin/sh
# Збирає непідписаний dist/RezkaTV-ios.ipa для встановлення через AltStore або SideStore
# (вони самі підписують файл вашим Apple ID). Потрібен Xcode.
set -e
cd "$(dirname "$0")/.."
DEV="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
export DEVELOPER_DIR="$DEV"
OUT=ios/build
rm -rf "$OUT/Payload"
xcodebuild -project ios/RezkaTV.xcodeproj -scheme RezkaTV -configuration Release \
    -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath "$OUT/dd" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY= -quiet build
mkdir -p "$OUT/Payload" dist
cp -R "$OUT/dd/Build/Products/Release-iphoneos/RezkaTV.app" "$OUT/Payload/"
rm -f dist/RezkaTV-ios.ipa
(cd "$OUT" && zip -qr ../../dist/RezkaTV-ios.ipa Payload)
echo "dist/RezkaTV-ios.ipa"
