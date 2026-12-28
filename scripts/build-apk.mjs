import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const androidDir = join(root, 'android');
const javaHome = process.env.JAVA_HOME || 'C:\\Program Files\\Microsoft\\jdk-21.0.13.103-hotspot';
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'AppData', 'Local', 'Android', 'Sdk');

function run(command, args, cwd = root) {
  // No Windows, .cmd e .bat só rodam com shell; as aspas protegem os espaços do caminho.
  const result = spawnSync(command, args, {
    cwd,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(join(javaHome, 'bin', 'java.exe'))) {
  console.error('Java 21 não encontrado. Instale o JDK 21 e rode npm run apk de novo.');
  process.exit(1);
}
if (!existsSync(sdk)) {
  console.error(`Android SDK não encontrado em ${sdk}.`);
  process.exit(1);
}

writeFileSync(join(androidDir, 'local.properties'), `sdk.dir=${sdk.replace(/\\/g, '\\\\')}\n`);

// Chave de assinatura: criada uma única vez. Sem ela não dá para atualizar o app já instalado.
const keyDir = join(androidDir, 'keystore');
const keyFile = join(keyDir, 'guaracamp.p12');
const keyProps = join(keyDir, 'keystore.properties');
if (existsSync(keyFile) !== existsSync(keyProps)) {
  console.error(`A pasta ${keyDir} está incompleta. Restaure o backup da chave antes de gerar o APK.`);
  process.exit(1);
}
if (!existsSync(keyFile)) {
  mkdirSync(keyDir, { recursive: true });
  const password = randomBytes(24).toString('hex');
  const result = spawnSync(join(javaHome, 'bin', 'keytool.exe'), [
    '-genkeypair', '-keystore', keyFile, '-storetype', 'PKCS12', '-alias', 'guaracamp',
    '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
    '-storepass', password, '-dname', 'CN=Guaracamp Pesquisa, O=Guaracamp, C=BR',
  ], { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
  writeFileSync(keyProps, `storeFile=keystore/guaracamp.p12\nstorePassword=${password}\nkeyAlias=guaracamp\nkeyPassword=${password}\n`);
  console.log(`Chave de assinatura criada em ${keyDir}. Guarde uma cópia dessa pasta.`);
}

run('npm', ['run', 'build']);
// O APK publicado no site não pode ir para dentro do próximo APK.
rmSync(join(root, 'dist', 'download'), { recursive: true, force: true });
run('npx', ['cap', 'sync', 'android']);

// Minutos desde 1970: sempre maior que o da versão anterior.
const versionCode = Math.floor(Date.now() / 60000);
// Sempre do zero: restos de uma compilação anterior já quebraram a geração.
run(`"${join(androidDir, 'gradlew.bat')}"`, ['clean', 'assembleRelease', `-PappVersionCode=${versionCode}`], androidDir);

const built = join(androidDir, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!existsSync(built)) {
  console.error('O APK não foi gerado.');
  process.exit(1);
}

for (const folder of [join(root, 'public', 'download'), join(root, 'dist', 'download')]) {
  mkdirSync(folder, { recursive: true });
  copyFileSync(built, join(folder, 'Guaracamp-Pesquisa.apk'));
}
console.log(`APK pronto (${(statSync(built).size / 1048576).toFixed(1)} MB): public/download/Guaracamp-Pesquisa.apk`);
