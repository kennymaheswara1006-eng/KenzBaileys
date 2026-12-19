import { proto } from 'protococktail'
import { normalizePhoneNumber, formatPairingCode } from '../../Bot/connection-manager'
import { parseCommand } from '../../Bot/message-handler'
import { parseMessage } from '../../Bot/message-parser'
import type { WAMessage } from '../../Types'

const base = (message: proto.IMessage | null, extra: Partial<WAMessage> = {}): WAMessage => ({
	key: { remoteJid: '628111@s.whatsapp.net', id: 'ABC', fromMe: false },
	messageTimestamp: 1_700_000_000,
	message,
	...extra
})

describe('parseMessage', () => {
	it('reads plain and extended text', () => {
		expect(parseMessage(base({ conversation: 'halo' })).text).toBe('halo')
		const ext = parseMessage(base({ extendedTextMessage: { text: 'link' } }))
		expect(ext.kind).toBe('text')
		expect(ext.text).toBe('link')
	})

	it('unwraps ephemeral and view once wrappers', () => {
		const parsed = parseMessage(
			base({ ephemeralMessage: { message: { viewOnceMessage: { message: { imageMessage: { caption: 'cap', mimetype: 'image/jpeg' } } } } } })
		)
		expect(parsed.kind).toBe('image')
		expect(parsed.text).toBe('cap')
		expect(parsed.viewOnce).toBe(true)
		expect(parsed.media?.mimetype).toBe('image/jpeg')
	})

	it('tells voice notes from audio', () => {
		expect(parseMessage(base({ audioMessage: { ptt: true } })).kind).toBe('voice')
		expect(parseMessage(base({ audioMessage: { ptt: false } })).kind).toBe('audio')
	})

	it('reads button and list replies', () => {
		const button = parseMessage(base({ buttonsResponseMessage: { selectedButtonId: 'yes', selectedDisplayText: 'Ya' } }))
		expect(button.kind).toBe('button_reply')
		expect(button.selected?.id).toBe('yes')
		const list = parseMessage(base({ listResponseMessage: { title: 'Satu', singleSelectReply: { selectedRowId: 'row1' } } }))
		expect(list.selected?.id).toBe('row1')
	})

	it('reads the quoted message', () => {
		const parsed = parseMessage(
			base({
				extendedTextMessage: {
					text: 'balasan',
					contextInfo: { stanzaId: 'Q1', participant: '628222@s.whatsapp.net', quotedMessage: { conversation: 'asli' } }
				}
			})
		)
		expect(parsed.quoted?.text).toBe('asli')
		expect(parsed.quoted?.id).toBe('Q1')
	})

	it('classifies revokes and unknown content without throwing', () => {
		const revoke = parseMessage(
			base({ protocolMessage: { type: proto.Message.ProtocolMessage.Type.REVOKE, key: { id: 'GONE' } } })
		)
		expect(revoke.kind).toBe('revoke')
		expect(revoke.targetId).toBe('GONE')
		expect(parseMessage(base({ someFutureMessage: {} } as proto.IMessage)).kind).toBe('unknown')
	})

	it('flags undecryptable messages', () => {
		const parsed = parseMessage(base(null, { messageStubType: proto.WebMessageInfo.StubType.CIPHERTEXT }))
		expect(parsed.undecryptable).toBe(true)
		expect(parsed.kind).toBe('undecryptable')
	})

	it('resolves the sender in groups', () => {
		const parsed = parseMessage({
			key: { remoteJid: '1203@g.us', id: 'G1', fromMe: false, participant: '628333@s.whatsapp.net' },
			message: { conversation: 'hi' }
		})
		expect(parsed.isGroup).toBe(true)
		expect(parsed.sender).toBe('628333@s.whatsapp.net')
	})
})

describe('parseCommand', () => {
	it('splits prefix, name and args', () => {
		expect(parseCommand('!Echo a  b', ['!'])).toEqual({ prefix: '!', name: 'echo', args: ['a', 'b'], argText: 'a  b' })
	})

	it('ignores text without a prefix', () => {
		expect(parseCommand('halo', ['!', '/'])).toBeUndefined()
	})
})

describe('pairing helpers', () => {
	it('normalizes phone numbers', () => {
		expect(normalizePhoneNumber('+62 811-2345-678')).toBe('628112345678')
	})

	it('rejects numbers without a country code', () => {
		expect(() => normalizePhoneNumber('08112345678')).toThrow()
		expect(() => normalizePhoneNumber('123')).toThrow()
	})

	it('formats codes', () => {
		expect(formatPairingCode('ABCD1234')).toBe('ABCD-1234')
	})
})
