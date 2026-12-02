import {expect} from 'chai'

import {Networks} from '../../src/Ada'
import {InvalidDataReason} from '../../src/errors'
import {parseCertificate} from '../../src/parsing/certificate'
import {parseCVote} from '../../src/parsing/cVote'
import {parseNativeScript} from '../../src/parsing/nativeScript'
import {parsePoolParams} from '../../src/parsing/poolRegistration'
import {parseSignTransactionRequest} from '../../src/parsing/transaction'
import type {
  NativeScript,
  NestedSubTransaction,
  PoolRegistrationParams,
  PoolRetirementParams,
  RequiredTopLevelGuard,
  SubTransaction,
  Transaction,
} from '../../src/types/public'
import {
  CertificateType,
  CredentialParamsType,
  NativeScriptType,
  PoolKeyType,
  PoolOwnerType,
  PoolRewardAccountType,
  RelayType,
  TransactionSigningMode,
} from '../../src/types/public'
import {assert} from '../../src/utils/assert'
import {str_to_path} from '../../src/utils/address'
import {isUintStr, parseInt64_str, parseUint64_str} from '../../src/utils/parse'
import {int64_to_buf, uint64_to_buf} from '../../src/utils/serialize'
import {testsCVoteRegistrationCIP36} from '../integration/__fixtures__/signTxCVote'
import {
  inputs,
  outputs,
  shelleyBase,
} from '../integration/__fixtures__/txElements'

type BasicParseTest = {
  signed: boolean
  numberString: string
}

const basicParseTests: BasicParseTest[] = [
  {
    signed: true,
    numberString: '-123456',
  },
  {
    signed: true,
    numberString: '9223372036854775807',
  },
  {
    signed: true,
    numberString: '0',
  },
  {
    signed: true,
    numberString: '-9223372036854775808',
  },
  {
    signed: false,
    numberString: '0',
  },
  {
    signed: false,
    numberString: '9223372036854775807',
  },
  {
    signed: false,
    numberString: '18446744073709551615',
  },
]

const basePoolRegistrationParams: PoolRegistrationParams = {
  poolKey: {
    type: PoolKeyType.THIRD_PARTY,
    params: {
      keyHashHex: 'f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb4973',
    },
  },
  vrfKeyHashHex:
    '9d0f0f8a8c8f8e31a62a356f085676d42a0352f6b66df2e7f4ea8b6f2b1d87a3',
  pledge: '1000',
  cost: '500',
  margin: {
    numerator: '1',
    denominator: '2',
  },
  rewardAccount: {
    type: PoolRewardAccountType.THIRD_PARTY,
    params: {
      rewardAccountHex:
        'e1794d9b3408c9fb67b950a48a0690f070f117e9978f7fc1d120fc58ad',
    },
  },
  poolOwners: [
    {
      type: PoolOwnerType.THIRD_PARTY,
      params: {
        stakingKeyHashHex:
          '12d6c2f8c8a3b1745a65ec0c8b9d7c8e1df6a1d31c9f1e55cb0c7a11',
      },
    },
  ],
  relays: [
    {
      type: RelayType.SINGLE_HOST_IP_ADDR,
      params: {
        portNumber: 3000,
        ipv4: null,
        ipv6: '2001:db8::1',
      },
    },
  ],
  metadata: null,
}

describe('basicParseTest', () => {
  for (const {signed, numberString} of basicParseTests) {
    const bufferRep = Buffer.alloc(8)
    if (signed) {
      bufferRep.writeBigInt64BE(BigInt(numberString), 0)
    } else {
      bufferRep.writeBigUInt64BE(BigInt(numberString), 0)
    }

    assert(bufferRep.length === 8, 'invalid binary length')

    const serialized = signed
      ? int64_to_buf(
          parseInt64_str(
            numberString,
            {},
            InvalidDataReason.INPUT_INVALID_TX_HASH,
          ),
        )
      : uint64_to_buf(
          parseUint64_str(
            numberString,
            {},
            InvalidDataReason.INPUT_INVALID_TX_HASH,
          ),
        )
    expect(serialized.equals(bufferRep)).to.equal(true)
  }
})

describe('advancedParseTest', () => {
  it('parse int64 correctly', () => {
    const nmb = '1235543'
    const result = parseInt64_str(
      nmb,
      {},
      InvalidDataReason.INPUT_INVALID_TX_HASH,
    )
    expect(result).to.equal('1235543')
  })

  it('parse negative int64 correctly', () => {
    const nmb = '-123456'
    const result = parseInt64_str(
      nmb,
      {},
      InvalidDataReason.INPUT_INVALID_TX_HASH,
    )
    expect(result).to.equal('-123456')
  })

  it('throw error when trying to parse negative number as Uint', () => {
    const nmb = '-123456'
    // let result = parseUint64_str(nmb, {}, InvalidDataReason.INPUT_INVALID_TX_HASH)
    expect(() =>
      parseUint64_str(nmb, {}, InvalidDataReason.INPUT_INVALID_TX_HASH),
    ).to.throw(InvalidDataReason.INPUT_INVALID_TX_HASH)
  })

  it('rejects whitespace in bip32 path strings', () => {
    expect(() => str_to_path("1852'/1815'/0' /0/0")).to.throw(
      InvalidDataReason.INVALID_PATH,
    )
    expect(() => str_to_path("1852'/1815'/0'/0/0 ")).to.throw(
      InvalidDataReason.INVALID_PATH,
    )
    expect(() => str_to_path(" 1852'/1815'/0'/0/0")).to.throw(
      InvalidDataReason.INVALID_PATH,
    )
  })

  it('rejects native scripts deeper than the app limit', () => {
    let script: NativeScript = {
      type: NativeScriptType.PUBKEY_THIRD_PARTY,
      params: {
        keyHashHex: '3a55d9f68255dfbefa1efd711f82d005fae1be2e145d616c90cf0fa9',
      },
    }

    for (let i = 0; i < 11; i++) {
      script = {
        type: NativeScriptType.ALL,
        params: {scripts: [script]},
      }
    }

    expect(() => parseNativeScript(script)).to.throw(
      InvalidDataReason.DERIVE_NATIVE_SCRIPT_HASH_DEPTH_LIMIT_EXCEEDED,
    )
  })

  it('rejects CIP36 votecast payloads shorter than the app minimum', () => {
    expect(() =>
      parseCVote({
        voteCastDataHex: 'aa'.repeat(33),
        witnessPath: [0x80000000, 0x80000000, 0x80000000, 0, 0],
      }),
    ).to.throw(InvalidDataReason.CVOTE_INVALID_VOTECAST_DATA)
  })

  it('rejects a pool retirement with neither or both pool key forms', () => {
    const poolKeyPath = str_to_path("1853'/1815'/0'/0'")
    const poolKeyHash =
      'f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb4973'
    // the public type forbids both cases at compile time; JS callers can still send them
    const invalidParams = [
      {retirementEpoch: 10},
      {poolKeyPath, poolKeyHash, retirementEpoch: 10},
    ] as unknown as PoolRetirementParams[]

    for (const params of invalidParams) {
      expect(() =>
        parseCertificate({
          type: CertificateType.STAKE_POOL_RETIREMENT,
          params,
        }),
      ).to.throw(InvalidDataReason.POOL_RETIREMENT_INVALID_POOL_KEY)
    }
  })

  it('accepts canonical uint strings and rejects non-canonical ones', () => {
    expect(isUintStr('0', {})).to.equal(true)
    expect(isUintStr('7', {})).to.equal(true)
    expect(isUintStr('42', {})).to.equal(true)

    expect(isUintStr('', {})).to.equal(false)
    expect(isUintStr('00', {})).to.equal(false)
    expect(isUintStr('007', {})).to.equal(false)
    expect(isUintStr('+7', {})).to.equal(false)
    expect(isUintStr(' 7', {})).to.equal(false)
    expect(isUintStr('7 ', {})).to.equal(false)
  })

  it('accepts compressed IPv6 relay addresses', () => {
    const parsed = parsePoolParams(basePoolRegistrationParams)
    expect(parsed.relays[0].type).to.equal(RelayType.SINGLE_HOST_IP_ADDR)
    if (parsed.relays[0].type !== RelayType.SINGLE_HOST_IP_ADDR) {
      throw new Error('expected single-host IP relay')
    }
    expect(parsed.relays[0].ipv6?.toString('hex')).to.equal(
      '20010db8000000000000000000000001',
    )
  })

  it('accepts special compressed IPv6 relay forms', () => {
    const loopback = parsePoolParams({
      ...basePoolRegistrationParams,
      relays: [
        {
          type: RelayType.SINGLE_HOST_IP_ADDR,
          params: {
            portNumber: 3000,
            ipv4: null,
            ipv6: '::1',
          },
        },
      ],
    })

    const mappedIpv4 = parsePoolParams({
      ...basePoolRegistrationParams,
      relays: [
        {
          type: RelayType.SINGLE_HOST_IP_ADDR,
          params: {
            portNumber: 3000,
            ipv4: null,
            ipv6: '::ffff:192.168.0.1',
          },
        },
      ],
    })

    if (loopback.relays[0].type !== RelayType.SINGLE_HOST_IP_ADDR) {
      throw new Error('expected single-host IP relay')
    }
    if (mappedIpv4.relays[0].type !== RelayType.SINGLE_HOST_IP_ADDR) {
      throw new Error('expected single-host IP relay')
    }

    expect(loopback.relays[0].ipv6?.toString('hex')).to.equal(
      '00000000000000000000000000000001',
    )
    expect(mappedIpv4.relays[0].ipv6?.toString('hex')).to.equal(
      '00000000000000000000ffffc0a80001',
    )
  })

  it('rejects malformed IPv6 relay addresses', () => {
    const invalidIpv6Addresses = [
      '2001::db8::1',
      '2001:db8:1',
      '2001:db8:::1',
      '2001:db8::gggg',
      '2001:db8::192.168.0.1:1',
    ]

    for (const ipv6 of invalidIpv6Addresses) {
      expect(() =>
        parsePoolParams({
          ...basePoolRegistrationParams,
          relays: [
            {
              type: RelayType.SINGLE_HOST_IP_ADDR,
              params: {
                portNumber: 3000,
                ipv4: null,
                ipv6,
              },
            },
          ],
        }),
      ).to.throw(InvalidDataReason.RELAY_INVALID_IPV6)
    }
  })

  it('accepts unknown transaction fields with an undefined or null value', () => {
    const signingMode = TransactionSigningMode.ORDINARY_TRANSACTION
    const parsed = parseSignTransactionRequest({signingMode, tx: shelleyBase})

    for (const value of [undefined, null]) {
      const tx = {...shelleyBase, unknownField: value} as Transaction
      expect(parseSignTransactionRequest({signingMode, tx})).to.deep.equal(
        parsed,
      )
    }
  })

  it('rejects unknown transaction fields with a value', () => {
    const signingMode = TransactionSigningMode.ORDINARY_TRANSACTION
    // the public type forbids unknown fields; JS callers can still send them
    for (const value of [false, 0, '', [], {}, [{e0: 1}]]) {
      const tx = {...shelleyBase, unknownField: value} as Transaction
      expect(() => parseSignTransactionRequest({signingMode, tx})).to.throw(
        InvalidDataReason.TX_UNKNOWN_FIELD,
      )
    }
  })

  const subTransactionBody: SubTransaction = {
    network: shelleyBase.network,
    inputs: shelleyBase.inputs,
    outputs: shelleyBase.outputs,
  }
  const subTransaction: NestedSubTransaction = {
    body: subTransactionBody,
    witnessSetHex: 'a0',
  }
  // the public types forbid most of these values; JS callers can still send them
  const parseWithSubTransactions = (subTransactions: unknown) =>
    parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {...shelleyBase, subTransactions} as Transaction,
    })

  it('parses a sub-transaction in a transaction body', () => {
    const [parsed] = parseWithSubTransactions([subTransaction]).tx
      .subTransactions
    expect(parsed.body.fee).to.equal(null)
    expect(parsed.tagCborSets).to.equal(false)
    expect(parsed.witnessSetHex).to.equal('a0')
    expect(parsed.auxiliaryDataHex).to.equal(null)
  })

  it('rejects malformed sub-transactions', () => {
    const cases: Array<[unknown, InvalidDataReason]> = [
      [{}, InvalidDataReason.SUB_TRANSACTIONS_NOT_ARRAY],
      [[null], InvalidDataReason.SUB_TRANSACTION_INVALID],
      [
        [{...subTransaction, body: null}],
        InvalidDataReason.SUB_TRANSACTION_INVALID,
      ],
      [
        [{...subTransaction, unknownField: 1}],
        InvalidDataReason.TX_UNKNOWN_FIELD,
      ],
      [
        [{...subTransaction, tagCborSets: 1}],
        InvalidDataReason.SUB_TRANSACTION_INVALID_TAG_CBOR_SETS,
      ],
      [
        [{...subTransaction, witnessSetHex: undefined}],
        InvalidDataReason.SUB_TRANSACTION_INVALID_WITNESS_SET,
      ],
      [
        [{...subTransaction, witnessSetHex: ''}],
        InvalidDataReason.SUB_TRANSACTION_INVALID_WITNESS_SET,
      ],
      [
        [{...subTransaction, auxiliaryDataHex: ''}],
        InvalidDataReason.SUB_TRANSACTION_INVALID_AUXILIARY_DATA,
      ],
      [
        [
          {
            ...subTransaction,
            body: {...subTransactionBody, network: Networks.Testnet},
          },
        ],
        InvalidDataReason.SUB_TRANSACTION_NETWORK_MISMATCH,
      ],
      [
        [
          {
            ...subTransaction,
            body: {
              ...subTransactionBody,
              auxiliaryData: testsCVoteRegistrationCIP36[0].tx.auxiliaryData,
            },
          },
        ],
        InvalidDataReason.SUB_TRANSACTION_CIP36_REGISTRATION_NOT_ALLOWED,
      ],
    ]
    for (const [subTransactions, reason] of cases) {
      expect(() => parseWithSubTransactions(subTransactions)).to.throw(reason)
    }
  })

  it('rejects fields that a sub-transaction body does not have', () => {
    const cases: Array<[Record<string, unknown>, InvalidDataReason]> = [
      [{fee: 42}, InvalidDataReason.SUB_TRANSACTION_FEE_NOT_ALLOWED],
      [
        {collateralInputs: [inputs.utxoShelley]},
        InvalidDataReason.SUB_TRANSACTION_COLLATERAL_INPUTS_NOT_ALLOWED,
      ],
      [
        {collateralOutput: outputs.externalByronMainnet},
        InvalidDataReason.SUB_TRANSACTION_COLLATERAL_OUTPUT_NOT_ALLOWED,
      ],
      [
        {totalCollateral: 10},
        InvalidDataReason.SUB_TRANSACTION_TOTAL_COLLATERAL_NOT_ALLOWED,
      ],
      [
        {subTransactions: [subTransaction]},
        InvalidDataReason.SUB_TRANSACTION_SUB_TRANSACTIONS_NOT_ALLOWED,
      ],
    ]
    for (const [fields, reason] of cases) {
      expect(() =>
        parseWithSubTransactions([
          {...subTransaction, body: {...subTransactionBody, ...fields}},
        ]),
      ).to.throw(reason)
    }
  })

  const requiredTopLevelGuard: RequiredTopLevelGuard = {
    credential: {
      type: CredentialParamsType.KEY_HASH,
      keyHashHex: '14c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124',
    },
  }
  const parseWithRequiredTopLevelGuards = (requiredTopLevelGuards: unknown) =>
    parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {...shelleyBase, requiredTopLevelGuards} as Transaction,
    })

  it('parses required top-level guards in a transaction body and a sub-transaction body', () => {
    const datumHex = 'd87980'
    const guards = [requiredTopLevelGuard, {...requiredTopLevelGuard, datumHex}]

    const {tx} = parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {
        ...shelleyBase,
        requiredTopLevelGuards: guards,
        subTransactions: [
          {
            ...subTransaction,
            body: {...subTransactionBody, requiredTopLevelGuards: guards},
          },
        ],
      },
    })

    for (const parsedGuards of [
      tx.requiredTopLevelGuards,
      tx.subTransactions[0].body.requiredTopLevelGuards,
    ]) {
      expect(parsedGuards.map((guard) => guard.datumHex)).to.deep.equal([
        null,
        datumHex,
      ])
    }
  })

  it('rejects malformed required top-level guards', () => {
    const cases: Array<[unknown, InvalidDataReason]> = [
      [{}, InvalidDataReason.REQUIRED_TOP_LEVEL_GUARDS_NOT_ARRAY],
      [[null], InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID],
      [
        [{...requiredTopLevelGuard, unknownField: 1}],
        InvalidDataReason.TX_UNKNOWN_FIELD,
      ],
      [
        [{...requiredTopLevelGuard, credential: null}],
        InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID_CREDENTIAL,
      ],
      [
        [
          {
            credential: {
              type: CredentialParamsType.KEY_HASH,
              keyHashHex: '14c1',
            },
          },
        ],
        InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID_CREDENTIAL,
      ],
      [
        [{...requiredTopLevelGuard, datumHex: ''}],
        InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID_DATUM,
      ],
      [
        [{...requiredTopLevelGuard, datumHex: 'zz'}],
        InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID_DATUM,
      ],
    ]
    for (const [requiredTopLevelGuards, reason] of cases) {
      expect(() =>
        parseWithRequiredTopLevelGuards(requiredTopLevelGuards),
      ).to.throw(reason)
    }
  })
})
