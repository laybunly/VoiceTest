#!/usr/bin/env python3
"""
Baut die Android-APK der LG Fernbedienung ohne Android-SDK und ohne Gradle.

Benötigt: JDK (javac), Python 3 mit dem Paket "cryptography", Internetzugang zu Maven Central.

Schritte:
  1. Lädt android-all (Robolectric, Framework-Klassen zum Kompilieren) und dx (Dex-Compiler)
     von Maven Central.
  2. Kompiliert die Java-Quellen und wandelt sie mit dx in classes.dex um.
  3. Übersetzt AndroidManifest.xml ins binäre AXML-Format und erzeugt resources.arsc (App-Icon).
  4. Packt alles inklusive Weboberfläche (../public) in eine ausgerichtete ZIP-Datei.
  5. Signiert mit APK Signature Scheme v2 (Schlüssel in keystore/, wird bei Bedarf erzeugt).

Aufruf:  python3 build.py        ->  dist/LG-Fernbedienung.apk
"""

import glob
import hashlib
import io
import os
import re
import shutil
import struct
import subprocess
import sys
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CACHE = os.path.join(HERE, '.cache')
BUILD = os.path.join(HERE, 'build')
DIST = os.path.join(HERE, 'dist')
KEYDIR = os.path.join(HERE, 'keystore')
APK_NAME = 'LG-Fernbedienung.apk'

MAVEN = 'https://repo1.maven.org/maven2/'
ANDROID_ALL = 'org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar'
DX = 'com/google/android/tools/dx/1.7/dx-1.7.jar'

ANDROID_NS = 'http://schemas.android.com/apk/res/android'
PACKAGE_ID = 0x7f


def log(*a):
    print('[build]', *a, flush=True)


# ---------------------------------------------------------------------------- Downloads

def fetch(rel):
    os.makedirs(CACHE, exist_ok=True)
    dest = os.path.join(CACHE, os.path.basename(rel))
    if not os.path.exists(dest):
        log('lade', os.path.basename(rel))
        with urllib.request.urlopen(MAVEN + rel) as r, open(dest + '.part', 'wb') as f:
            shutil.copyfileobj(r, f)
        os.replace(dest + '.part', dest)
    return dest


# ---------------------------------------------------------------------------- Java -> dex

def compile_dex(android_jar, dx_jar):
    classes = os.path.join(BUILD, 'classes')
    shutil.rmtree(classes, ignore_errors=True)
    os.makedirs(classes)
    sources = sorted(glob.glob(os.path.join(HERE, 'src', '**', '*.java'), recursive=True))
    log('kompiliere', len(sources), 'Java-Dateien')
    env = dict(os.environ, JAVA_TOOL_OPTIONS='', _JAVA_OPTIONS='')
    subprocess.run(['javac', '-nowarn', '-Xlint:-options', '--release', '8', '-encoding', 'UTF-8',
                    '-cp', android_jar, '-d', classes] + sources, check=True, env=env)
    # dx 1.7 versteht nur Klassendateien bis Version 50 (Java 6). Der Code verwendet keine
    # Lambdas/invokedynamic, daher ist das Herabsetzen der Versionsnummer unbedenklich.
    for f in glob.glob(os.path.join(classes, '**', '*.class'), recursive=True):
        with open(f, 'r+b') as fh:
            data = bytearray(fh.read())
            data[6:8] = b'\x00\x32'
            fh.seek(0)
            fh.write(data)
    dex = os.path.join(BUILD, 'classes.dex')
    log('erzeuge classes.dex')
    subprocess.run(['java', '-cp', dx_jar, 'com.android.dx.command.Main', '--dex',
                    '--output=' + dex, classes], check=True, env=env)
    with open(dex, 'rb') as f:
        return f.read()


# ---------------------------------------------------------------------------- Binäre Strukturen

def string_pool(strings):
    """ResStringPool im UTF-16-Format."""
    offsets, data = [], bytearray()
    for s in strings:
        offsets.append(len(data))
        enc = s.encode('utf-16-le')
        n = len(enc) // 2
        if n > 0x7fff:
            data += struct.pack('<HH', 0x8000 | (n >> 16), n & 0xffff)
        else:
            data += struct.pack('<H', n)
        data += enc + b'\x00\x00'
    while len(data) % 4:
        data += b'\x00'
    header_size = 28
    strings_start = header_size + 4 * len(strings)
    size = strings_start + len(data)
    out = struct.pack('<HHIIIIII', 0x0001, header_size, size, len(strings), 0, 0, strings_start, 0)
    out += b''.join(struct.pack('<I', o) for o in offsets)
    return out + bytes(data)


# Ressourcen-IDs der Android-Attribute (geprüft gegen android.R$attr)
ATTR_IDS = {
    'theme': 0x01010000, 'label': 0x01010001, 'icon': 0x01010002, 'name': 0x01010003,
    'exported': 0x01010010, 'configChanges': 0x0101001f, 'minSdkVersion': 0x0101020c,
    'versionCode': 0x0101021b, 'versionName': 0x0101021c, 'windowSoftInputMode': 0x0101022b,
    'targetSdkVersion': 0x01010270, 'allowBackup': 0x01010280, 'hardwareAccelerated': 0x010102d3,
    'usesCleartextTraffic': 0x010104ec,
}
# Framework-Ressourcen, die im Manifest referenziert werden (geprüft gegen android.R$style)
FRAMEWORK_REFS = {
    '@android:style/Theme.DeviceDefault.NoActionBar': 0x01030129,
}
INT_ATTRS = {'versionCode', 'minSdkVersion', 'targetSdkVersion'}
FLAG_ATTRS = {
    'configChanges': {'mcc': 0x1, 'mnc': 0x2, 'locale': 0x4, 'touchscreen': 0x8, 'keyboard': 0x10,
                      'keyboardHidden': 0x20, 'navigation': 0x40, 'orientation': 0x80,
                      'screenLayout': 0x100, 'uiMode': 0x200, 'screenSize': 0x400,
                      'smallestScreenSize': 0x800, 'density': 0x1000, 'layoutDirection': 0x2000},
    'windowSoftInputMode': {'stateUnspecified': 0, 'stateUnchanged': 1, 'stateHidden': 2,
                            'stateAlwaysHidden': 3, 'stateVisible': 4, 'stateAlwaysVisible': 5,
                            'adjustUnspecified': 0, 'adjustResize': 0x10, 'adjustPan': 0x20,
                            'adjustNothing': 0x30},
}

TYPE_REFERENCE, TYPE_STRING, TYPE_INT_DEC, TYPE_INT_HEX, TYPE_INT_BOOLEAN = 0x01, 0x03, 0x10, 0x11, 0x12


def read_gradle_config():
    """Paketname, Version und SDK-Stufen aus app/build.gradle (einzige Quelle für beide Build-Wege)."""
    text = open(os.path.join(HERE, 'app', 'build.gradle'), encoding='utf-8').read()

    def get(key, quoted):
        pat = key + (r"\s+['\"]([^'\"]+)['\"]" if quoted else r'\s+(\d+)')
        m = re.search(pat, text)
        if not m:
            raise SystemExit('%s nicht in app/build.gradle gefunden' % key)
        return m.group(1)

    return {'package': get('applicationId', True), 'versionCode': get('versionCode', False),
            'versionName': get('versionName', True), 'minSdk': get('minSdk', False),
            'targetSdk': get('targetSdk', False)}


def encode_manifest(path, resources, cfg):
    tree = ET.parse(path)
    root = tree.getroot()
    a = '{%s}' % ANDROID_NS
    root.set('package', cfg['package'])
    root.set(a + 'versionCode', cfg['versionCode'])
    root.set(a + 'versionName', cfg['versionName'])
    sdk = ET.Element('uses-sdk', {a + 'minSdkVersion': cfg['minSdk'], a + 'targetSdkVersion': cfg['targetSdk']})
    root.insert(0, sdk)

    elements = []          # (tag, attrs[(ns, name, value)], children)

    def walk(el):
        tag = el.tag
        attrs = []
        for k, v in el.attrib.items():
            if k.startswith('{'):
                ns, name = k[1:].split('}')
            else:
                ns, name = None, k
            attrs.append((ns, name, v))
        return (tag, attrs, [walk(c) for c in el])

    tree_data = walk(root)

    # String-Pool: zuerst Attributnamen mit Ressourcen-ID (für die Resource-Map), dann der Rest
    res_names, others = [], []

    def collect(node):
        tag, attrs, children = node
        for ns, name, v in attrs:
            if ns == ANDROID_NS:
                if name not in ATTR_IDS:
                    raise SystemExit('Unbekanntes Attribut android:%s – bitte in ATTR_IDS ergänzen' % name)
                if name not in res_names:
                    res_names.append(name)
            elif name not in others:
                others.append(name)
            others.append(v)
        others.append(tag)
        for c in children:
            collect(c)

    collect(tree_data)
    strings = list(res_names)
    for s in [ANDROID_NS, 'android'] + others:
        if s not in strings:
            strings.append(s)
    idx = {s: i for i, s in enumerate(strings)}

    def value_of(name, ns, v):
        if v in FRAMEWORK_REFS:
            return TYPE_REFERENCE, FRAMEWORK_REFS[v], 0xffffffff
        if v.startswith('@'):
            if v not in resources:
                raise SystemExit('Unbekannte Ressource ' + v)
            return TYPE_REFERENCE, resources[v], 0xffffffff
        if ns == ANDROID_NS and name in INT_ATTRS:
            return TYPE_INT_DEC, int(v), 0xffffffff
        if ns == ANDROID_NS and name in FLAG_ATTRS:
            val = 0
            for part in v.split('|'):
                val |= FLAG_ATTRS[name][part.strip()]
            return TYPE_INT_HEX, val, 0xffffffff
        if v in ('true', 'false'):
            return TYPE_INT_BOOLEAN, 0xffffffff if v == 'true' else 0, 0xffffffff
        return TYPE_STRING, idx[v], idx[v]

    body = bytearray()
    ns_uri, ns_prefix = idx[ANDROID_NS], idx['android']
    body += struct.pack('<HHIIIII', 0x0100, 16, 24, 1, 0xffffffff, ns_prefix, ns_uri)

    def emit(node):
        tag, attrs, children = node
        enc = []
        for ns, name, v in attrs:
            rid = ATTR_IDS.get(name, 0) if ns == ANDROID_NS else 0
            dtype, data, raw = value_of(name, ns, v)
            enc.append((rid, idx[name], struct.pack('<IIIHBBI',
                                                    ns_uri if ns == ANDROID_NS else 0xffffffff,
                                                    idx[name], raw, 8, 0, dtype, data & 0xffffffff)))
        enc.sort(key=lambda e: (e[0], e[1]))   # nach Ressourcen-ID sortiert, wie aapt
        attr_bytes = b''.join(e[2] for e in enc)
        size = 16 + 20 + len(attr_bytes)
        body.extend(struct.pack('<HHIII', 0x0102, 16, size, 1, 0xffffffff))
        body.extend(struct.pack('<IIHHHHHH', 0xffffffff, idx[tag], 20, 20, len(enc), 0, 0, 0))
        body.extend(attr_bytes)
        for c in children:
            emit(c)
        body.extend(struct.pack('<HHIIIII', 0x0103, 16, 24, 1, 0xffffffff, 0xffffffff, idx[tag]))

    emit(tree_data)
    body += struct.pack('<HHIIIII', 0x0101, 16, 24, 1, 0xffffffff, ns_prefix, ns_uri)

    pool = string_pool(strings)
    resmap = struct.pack('<HHI', 0x0180, 8, 8 + 4 * len(res_names)) + b''.join(
        struct.pack('<I', ATTR_IDS[n]) for n in res_names)
    content = pool + resmap + bytes(body)
    return struct.pack('<HHI', 0x0003, 8, 8 + len(content)) + content


def encode_arsc(package_name, entries, density=0):
    """
    Minimale resources.arsc mit einem Typ ("mipmap") und Datei-Ressourcen in der Standardkonfiguration.
    entries: Liste von (name, pfad_im_apk). Liefert (arsc_bytes, {'@mipmap/name': id}).
    """
    type_name = 'mipmap'
    values = string_pool([p for _, p in entries])
    type_strings = string_pool([type_name])
    key_strings = string_pool([n for n, _ in entries])

    count = len(entries)
    spec = struct.pack('<HHIBBHI', 0x0202, 16, 16 + 4 * count, 1, 0, 0, count) + b'\x00\x00\x00\x00' * count

    # ResTable_config (64 Byte): size, imsi, locale, screenType(orientation, touchscreen, density) …
    config = bytearray(struct.pack('<I', 64) + b'\x00' * 60)
    struct.pack_into('<H', config, 14, density)
    config = bytes(config)
    header_size = 20 + len(config)
    entries_start = header_size + 4 * count
    entry_data = bytearray()
    offsets = []
    for i, _ in enumerate(entries):
        offsets.append(len(entry_data))
        entry_data += struct.pack('<HHI', 8, 0, i)                    # ResTable_entry
        entry_data += struct.pack('<HBBI', 8, 0, TYPE_STRING, i)       # Res_value
    type_chunk = struct.pack('<HHIBBHII', 0x0201, header_size, entries_start + len(entry_data),
                             1, 0, 0, count, entries_start)
    type_chunk += config + b''.join(struct.pack('<I', o) for o in offsets) + bytes(entry_data)

    pkg_header_size = 288
    name_bytes = package_name.encode('utf-16-le')[:254].ljust(256, b'\x00')
    type_strings_off = pkg_header_size
    key_strings_off = type_strings_off + len(type_strings)
    pkg_body = type_strings + key_strings + spec + type_chunk
    pkg = struct.pack('<HHII', 0x0200, pkg_header_size, pkg_header_size + len(pkg_body), PACKAGE_ID)
    pkg += name_bytes + struct.pack('<IIIII', type_strings_off, 1, key_strings_off, count, 0)
    pkg += pkg_body

    table_body = values + pkg
    arsc = struct.pack('<HHII', 0x0002, 12, 12 + len(table_body), 1) + table_body
    ids = {'@%s/%s' % (type_name, n): (PACKAGE_ID << 24) | (1 << 16) | i for i, (n, _) in enumerate(entries)}
    return arsc, ids


# ---------------------------------------------------------------------------- ZIP mit Alignment

def build_zip(files):
    """files: Liste (name, bytes, stored). Unkomprimierte Einträge werden auf 4 Byte ausgerichtet."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w') as zf:
        for name, data, stored in files:
            info = zipfile.ZipInfo(name, date_time=(2024, 1, 1, 0, 0, 0))
            info.external_attr = 0o644 << 16
            info.compress_type = zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED
            if stored:
                offset = buf.tell()
                base = offset + 30 + len(name.encode('utf-8'))
                pad = (-(base + 6)) % 4
                info.extra = struct.pack('<HHH', 0xD935, 2 + pad, 4) + b'\x00' * pad
            zf.writestr(info, data)
    return buf.getvalue()


# ---------------------------------------------------------------------------- Signatur (v2)

def load_or_create_key():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID
    import datetime

    key_path = os.path.join(KEYDIR, 'key.pem')
    cert_path = os.path.join(KEYDIR, 'cert.pem')
    if not os.path.exists(key_path):
        log('erzeuge neuen Signaturschlüssel in keystore/')
        os.makedirs(KEYDIR, exist_ok=True)
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'LG Fernbedienung')])
        now = datetime.datetime(2024, 1, 1, tzinfo=datetime.timezone.utc)
        cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
                .public_key(key.public_key()).serial_number(x509.random_serial_number())
                .not_valid_before(now).not_valid_after(now + datetime.timedelta(days=365 * 40))
                .sign(key, hashes.SHA256()))
        with open(key_path, 'wb') as f:
            f.write(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                      serialization.NoEncryption()))
        with open(cert_path, 'wb') as f:
            f.write(cert.public_bytes(serialization.Encoding.PEM))
    with open(key_path, 'rb') as f:
        key = serialization.load_pem_private_key(f.read(), password=None)
    with open(cert_path, 'rb') as f:
        cert = x509.load_pem_x509_certificate(f.read())
    return key, cert


def lp(b):
    return struct.pack('<I', len(b)) + b


def chunked_digest(sections):
    chunks = []
    for sec in sections:
        for i in range(0, len(sec), 1 << 20):
            c = sec[i:i + (1 << 20)]
            chunks.append(hashlib.sha256(b'\xa5' + struct.pack('<I', len(c)) + c).digest())
    return hashlib.sha256(b'\x5a' + struct.pack('<I', len(chunks)) + b''.join(chunks)).digest()


def sign_v2(apk):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    key, cert = load_or_create_key()
    eocd_off = apk.rfind(b'PK\x05\x06')
    cd_size, cd_off = struct.unpack('<II', apk[eocd_off + 12:eocd_off + 20])
    entries, cd, eocd = apk[:cd_off], apk[cd_off:cd_off + cd_size], apk[eocd_off:]

    algo = 0x0103  # RSASSA-PKCS1-v1_5 mit SHA2-256
    digest = chunked_digest([entries, cd, eocd])  # CD-Offset im EOCD bleibt = Start des Signaturblocks
    cert_der = cert.public_bytes(serialization.Encoding.DER)
    signed_data = (lp(lp(struct.pack('<I', algo) + lp(digest)))
                   + lp(lp(cert_der))
                   + lp(b''))
    signature = key.sign(signed_data, padding.PKCS1v15(), hashes.SHA256())
    pubkey = key.public_key().public_bytes(serialization.Encoding.DER,
                                           serialization.PublicFormat.SubjectPublicKeyInfo)
    signer = lp(signed_data) + lp(lp(struct.pack('<I', algo) + lp(signature))) + lp(pubkey)
    v2_value = lp(lp(signer))

    pair = struct.pack('<I', 0x7109871a) + v2_value
    pairs = struct.pack('<Q', len(pair)) + pair
    block_size = len(pairs) + 8 + 16          # Größe ohne das erste uint64
    block = struct.pack('<Q', block_size) + pairs + struct.pack('<Q', block_size) + b'APK Sig Block 42'

    new_eocd = bytearray(eocd)
    struct.pack_into('<I', new_eocd, 16, cd_off + len(block))
    return entries + block + cd + bytes(new_eocd)


# ---------------------------------------------------------------------------- Hauptprogramm

def main():
    os.makedirs(BUILD, exist_ok=True)
    android_jar = fetch(ANDROID_ALL)
    dx_jar = fetch(DX)
    dex = compile_dex(android_jar, dx_jar)

    cfg = read_gradle_config()
    log('Version', cfg['versionName'], '(%s), targetSdk %s' % (cfg['versionCode'], cfg['targetSdk']))
    icon_path = 'res/mipmap-xxxhdpi-v4/ic_launcher.png'
    arsc, resources = encode_arsc(cfg['package'], [('ic_launcher', icon_path)], density=640)
    manifest = encode_manifest(os.path.join(HERE, 'AndroidManifest.xml'), resources, cfg)

    files = [
        ('AndroidManifest.xml', manifest, False),
        ('classes.dex', dex, False),
        ('resources.arsc', arsc, True),
        (icon_path, open(os.path.join(HERE, 'res', 'mipmap-xxxhdpi', 'ic_launcher.png'), 'rb').read(), True),
    ]
    for f in sorted(os.listdir(os.path.join(ROOT, 'public'))):
        p = os.path.join(ROOT, 'public', f)
        if os.path.isfile(p):
            files.append(('assets/' + f, open(p, 'rb').read(), False))

    log('packe und signiere APK')
    apk = sign_v2(build_zip(files))
    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, APK_NAME)
    with open(out, 'wb') as f:
        f.write(apk)
    log('fertig:', out, '(%d KB)' % (len(apk) // 1024))


if __name__ == '__main__':
    main()
