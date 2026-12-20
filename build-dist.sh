set -euo pipefail
unset GITHUB_TOKEN GH_TOKEN || true
gh auth status >/dev/null 2>&1 || gh auth login -h github.com -p https -w -s repo,workflow
gh auth setup-git
REPO_URL=$(git config --get remote.origin.url)

git checkout main
git pull --ff-only origin main
corepack enable
pnpm install --frozen-lockfile
pnpm build

rm -rf /tmp/pack /tmp/dist && mkdir -p /tmp/pack /tmp/dist
pnpm --filter baileys pack --pack-destination /tmp/pack
tar -xzf /tmp/pack/*.tgz -C /tmp/dist --strip-components=1

# cegah npm membangun ulang saat dipasang dari GitHub
node -e "
const fs=require('fs');const f='/tmp/dist/package.json';const p=require(f);
for(const k of ['prepare','prepack','postinstall','preinstall','install']) delete (p.scripts||{})[k];
delete p.devDependencies;
fs.writeFileSync(f,JSON.stringify(p,null,2));"

if grep -q 'workspace:' /tmp/dist/package.json; then echo "GAGAL: masih ada workspace: di package.json"; exit 1; fi
[ -d /tmp/dist/lib ] || { echo "GAGAL: folder lib tidak ada"; exit 1; }
VERSION=$(node -p "require('/tmp/dist/package.json').version")

cd /tmp/dist
git init -q -b dist
git add -A
git -c user.name="kenz" -c user.email="kenz@users.noreply.github.com" commit -q -m "build: dist v$VERSION"
git remote add origin "$REPO_URL"
git push -f origin dist

mkdir -p /tmp/uji && cd /tmp/uji && rm -rf ./* && npm init -y >/dev/null && npm pkg set type=module >/dev/null
npm i "@whiskeysockets/baileys@github:kennymaheswara1006-eng/KenzBaileys#dist"
node -e "import('@whiskeysockets/baileys').then(m => console.log(typeof m.makeConnectionManager, typeof m.makeMessageHandler))"
