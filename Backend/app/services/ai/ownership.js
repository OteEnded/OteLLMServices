function normalizeInteger(value) {
  const normalized = Number(value)
  return Number.isInteger(normalized) && normalized > 0 ? normalized : null
}

export function getActorUserId(actor) {
  const ownerUserId = normalizeInteger(actor?.id)
  if (!ownerUserId) {
    throw new Error('Authenticated user is required')
  }
  return ownerUserId
}

export function buildOwnedMemoryKey(ownerUserId, storedKey) {
  const ownerId = getActorUserId({ id: ownerUserId })
  return `u:${ownerId}::${String(storedKey || '').trim()}`
}

export function parseOwnedMemoryKey(rawStoredKey, fallbackOwnerUserId = null) {
  const raw = String(rawStoredKey || '').trim()
  const match = raw.match(/^u:(\d+)::([\s\S]+)$/)

  if (!match) {
    return {
      ownerUserId: normalizeInteger(fallbackOwnerUserId),
      storedKey: raw,
    }
  }

  return {
    ownerUserId: normalizeInteger(match[1]),
    storedKey: match[2],
  }
}

export function buildOwnedFactSubject(ownerUserId, subject) {
  const ownerId = getActorUserId({ id: ownerUserId })
  return `u:${ownerId}::${String(subject || '').trim()}`
}

export function parseOwnedFactSubject(rawSubject, fallbackOwnerUserId = null) {
  const raw = String(rawSubject || '').trim()
  const match = raw.match(/^u:(\d+)::([\s\S]+)$/)

  if (!match) {
    return {
      ownerUserId: normalizeInteger(fallbackOwnerUserId),
      subject: raw,
    }
  }

  return {
    ownerUserId: normalizeInteger(match[1]),
    subject: match[2],
  }
}
