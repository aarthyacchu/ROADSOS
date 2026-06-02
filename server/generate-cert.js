/**
 * generate-cert.js — pure Node.js, zero dependencies
 * Run once:  node server/generate-cert.js
 * Creates cert.pem + key.pem in the server/ folder.
 */
import { generateKeyPairSync, createSign, randomBytes } from 'crypto'
import { existsSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { networkInterfaces } from 'os'

const __dirname = dirname(fileURLToPath(import.meta.url))
const certPath = join(__dirname, 'cert.pem')
const keyPath = join(__dirname, 'key.pem')

if (existsSync(certPath) && existsSync(keyPath)) {
  console.log('✅ cert.pem and key.pem already exist. Delete them to regenerate.')
  process.exit(0)
}

// Collect LAN IPs
const ips = new Set(['127.0.0.1'])
const ifaces = networkInterfaces()
for (const name of Object.keys(ifaces)) {
  for (const iface of ifaces[name]) {
    if (iface.family === 'IPv4' && !iface.internal) ips.add(iface.address)
  }
}
const ipList = [...ips]
console.log(`Generating self-signed cert for: localhost, ${ipList.join(', ')}`)

// Generate RSA key pair
const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
})

// ─── ASN.1 DER helpers ───
function derLen(len) {
  if (len < 0x80) return Buffer.from([len])
  if (len < 0x100) return Buffer.from([0x81, len])
  return Buffer.from([0x82, (len >> 8) & 0xff, len & 0xff])
}

function derSeq(bufs) {
  const body = Buffer.concat(bufs)
  return Buffer.concat([Buffer.from([0x30]), derLen(body.length), body])
}

function derSet(bufs) {
  const body = Buffer.concat(bufs)
  return Buffer.concat([Buffer.from([0x31]), derLen(body.length), body])
}

function derOid(oidStr) {
  const parts = oidStr.split('.').map(Number)
  const bytes = [40 * parts[0] + parts[1]]
  for (let i = 2; i < parts.length; i++) {
    let v = parts[i]
    if (v < 128) {
      bytes.push(v)
    } else {
      const tmp = []
      tmp.push(v & 0x7f)
      v >>= 7
      while (v > 0) {
        tmp.push((v & 0x7f) | 0x80)
        v >>= 7
      }
      tmp.reverse()
      bytes.push(...tmp)
    }
  }
  const buf = Buffer.from(bytes)
  return Buffer.concat([Buffer.from([0x06]), derLen(buf.length), buf])
}

function derUtf8(str) {
  const buf = Buffer.from(str, 'utf8')
  return Buffer.concat([Buffer.from([0x0c]), derLen(buf.length), buf])
}

function derInt(val) {
  if (Buffer.isBuffer(val)) {
    // Ensure positive (prepend 0x00 if high bit set)
    if (val[0] & 0x80) val = Buffer.concat([Buffer.from([0x00]), val])
    return Buffer.concat([Buffer.from([0x02]), derLen(val.length), val])
  }
  // Small integer
  const bytes = []
  if (val < 0) throw new Error('negative int not supported')
  if (val === 0) bytes.push(0)
  else {
    let v = val
    while (v > 0) { bytes.unshift(v & 0xff); v >>= 8 }
    if (bytes[0] & 0x80) bytes.unshift(0)
  }
  const buf = Buffer.from(bytes)
  return Buffer.concat([Buffer.from([0x02]), derLen(buf.length), buf])
}

function derBitString(buf) {
  // Wrap with 0 unused bits
  const body = Buffer.concat([Buffer.from([0x00]), buf])
  return Buffer.concat([Buffer.from([0x03]), derLen(body.length), body])
}

function derExplicit(tag, buf) {
  return Buffer.concat([Buffer.from([0xa0 | tag]), derLen(buf.length), buf])
}

function derOctetString(buf) {
  return Buffer.concat([Buffer.from([0x04]), derLen(buf.length), buf])
}

function derGeneralizedTime(date) {
  const s = date.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'
  const buf = Buffer.from(s, 'ascii')
  return Buffer.concat([Buffer.from([0x18]), derLen(buf.length), buf])
}

// ─── Build self-signed X.509 v3 cert ───
const serial = randomBytes(16)
serial[0] &= 0x7f // ensure positive

const now = new Date()
const notAfter = new Date(now)
notAfter.setFullYear(notAfter.getFullYear() + 1)

// Subject/Issuer: CN=ROADSOS Dev
const cn = derSeq([derOid('2.5.4.3'), derUtf8('ROADSOS Dev')])
const rdnSeq = derSeq([derSet([cn])])

// SHA-256 with RSA
const sigAlgOid = derSeq([derOid('1.2.840.113549.1.1.11'), Buffer.from([0x05, 0x00])])

// Extract public key DER from the generated key
const pubDer = publicKey.export({ type: 'spki', format: 'der' })

// Validity
const validity = derSeq([derGeneralizedTime(now), derGeneralizedTime(notAfter)])

// Extensions: Subject Alternative Name (SAN)
const sanEntries = []
// DNS: localhost (tag 2)
const localhostBuf = Buffer.from('localhost', 'ascii')
sanEntries.push(Buffer.concat([Buffer.from([0x82]), derLen(localhostBuf.length), localhostBuf]))
// IP addresses (tag 7)
for (const ip of ipList) {
  const ipBytes = Buffer.from(ip.split('.').map(Number))
  sanEntries.push(Buffer.concat([Buffer.from([0x87]), derLen(ipBytes.length), ipBytes]))
}
const sanValue = derSeq(sanEntries)
const sanExt = derSeq([
  derOid('2.5.29.17'), // subjectAltName
  derOctetString(sanValue),
])

// Basic Constraints: CA=false
const bcExt = derSeq([
  derOid('2.5.29.19'),
  derOctetString(derSeq([])),
])

const extensions = derExplicit(3, derSeq([sanExt, bcExt]))

// TBSCertificate
const tbs = derSeq([
  derExplicit(0, derInt(2)), // version v3
  derInt(serial),
  sigAlgOid,
  rdnSeq,           // issuer
  validity,
  rdnSeq,           // subject (self-signed, same as issuer)
  pubDer,           // subjectPublicKeyInfo (raw SPKI)
  extensions,
])

// Sign the TBS
const signer = createSign('SHA256')
signer.update(tbs)
const signature = signer.sign(privateKey)

// Full certificate
const cert = derSeq([tbs, sigAlgOid, derBitString(signature)])

// Convert to PEM
function toPem(tag, der) {
  const b64 = der.toString('base64')
  const lines = b64.match(/.{1,64}/g) || []
  return `-----BEGIN ${tag}-----\n${lines.join('\n')}\n-----END ${tag}-----\n`
}

const certPem = toPem('CERTIFICATE', cert)
const keyPem = privateKey.export({ type: 'pkcs8', format: 'pem' })

writeFileSync(certPath, certPem)
writeFileSync(keyPath, keyPem)

console.log('\n✅ Done! Files created:')
console.log(`   ${certPath}`)
console.log(`   ${keyPath}`)
console.log(`\nYour LAN IP: ${ipList.filter(ip => ip !== '127.0.0.1').join(', ')}`)
console.log('\nNext step: npm run dev:signal')
