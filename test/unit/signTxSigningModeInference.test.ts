import {expect} from 'chai'

import {InvalidData, InvalidDataReason} from '../../src/errors'
import {
  parseSignSubTransactionRequest,
  parseSignTransactionRequest,
} from '../../src/parsing/transaction'
import {TxBodyKind} from '../../src/types/internal'
import {
  AddressType,
  CertificateType,
  CredentialParamsType,
  PoolKeyType,
  PoolOwnerType,
  PoolRewardAccountType,
  type RequiredTopLevelGuard,
  type SubTransaction,
  type Transaction,
  TransactionSigningMode,
  TxOutputDestinationType,
  TxRequiredSignerType,
  type TxOutputAlonzo,
  VoteOption,
  VoterType,
} from '../../src/types/public'
import {str_to_path} from '../../src/utils/address'
import {
  accountBalanceIntervalsAllTypes,
  directDepositsAllCredentials,
} from '../integration/__fixtures__/txElements'
import type {SignTxTestCase} from '../integration/__fixtures__/signTx'
import {
  poolRegistrationOperatorTestCases,
  poolRegistrationOwnerTestCases,
  poolRegistrationPayerTestCases,
  poolRetirementPayerTestCases,
} from '../integration/__fixtures__/signTxPoolRegistration'

const deviceOwnedOutput: TxOutputAlonzo = {
  destination: {
    type: TxOutputDestinationType.DEVICE_OWNED,
    params: {
      type: AddressType.BASE_PAYMENT_KEY_STAKE_KEY,
      params: {
        spendingPath: [0x8000073c, 0x80000717, 0x80000000, 0, 1],
        stakingPath: [0x8000073c, 0x80000717, 0x80000000, 2, 0],
      },
    },
  },
  amount: 1_500_000,
}

const thirdPartyOutput: TxOutputAlonzo = {
  destination: {
    type: TxOutputDestinationType.THIRD_PARTY,
    params: {
      addressHex:
        '82d818582183581c9e1c71de652ec8b85fec296f0685ca3988781c94a2e1a5d89d92f45fa0001a0d0c2561',
    },
  },
  amount: 1_500_000,
}

const baseTx: Transaction = {
  network: {
    protocolMagic: 42,
    networkId: 0,
  },
  inputs: [
    {
      txHashHex:
        '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b7',
      outputIndex: 0,
      path: null,
    },
  ],
  outputs: [thirdPartyOutput],
  fee: 42,
  ttl: 10,
}

const baseSubTx: SubTransaction = {
  network: baseTx.network,
  inputs: baseTx.inputs,
  outputs: baseTx.outputs,
  ttl: 10,
}

const requiredTopLevelGuard: RequiredTopLevelGuard = {
  credential: {
    type: CredentialParamsType.KEY_HASH,
    keyHashHex: '14c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124',
  },
}

function expectInvalidData(fn: () => unknown, reason: InvalidDataReason): void {
  expect(fn).to.throw(InvalidData).with.property('message', reason)
}

describe('sign tx signing mode inference', () => {
  it('infers ordinary mode from the transaction body', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        outputs: [deviceOwnedOutput],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.ORDINARY_TRANSACTION,
    )
  })

  it('infers multisig mode from transaction credentials', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        withdrawals: [
          {
            amount: 1,
            stakeCredential: {
              type: CredentialParamsType.SCRIPT_HASH,
              scriptHashHex:
                '01234567890123456789012345678901234567890123456789012345',
            },
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.MULTISIG_TRANSACTION,
    )
  })

  it('infers multisig mode from additional witness paths when the body is neutral', () => {
    const parsed = parseSignTransactionRequest({
      tx: baseTx,
      additionalWitnessPaths: [[0x8000073e, 0x80000717, 0x80000000, 0, 0]],
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.MULTISIG_TRANSACTION,
    )
  })

  it('infers plutus mode from plutus-only fields', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        scriptDataHashHex:
          '0123456789012345678901234567890123456789012345678901234567890123',
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.PLUTUS_TRANSACTION,
    )
  })

  it('infers pool owner mode from a single pool registration certificate', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        certificates: [
          {
            type: CertificateType.STAKE_POOL_REGISTRATION,
            params: {
              poolKey: {
                type: PoolKeyType.THIRD_PARTY,
                params: {
                  keyHashHex:
                    '01234567890123456789012345678901234567890123456789012345',
                },
              },
              vrfKeyHashHex:
                '0123456789012345678901234567890123456789012345678901234567890123',
              pledge: 0,
              cost: 0,
              margin: {
                numerator: 0,
                denominator: 1,
              },
              rewardAccount: {
                type: PoolRewardAccountType.THIRD_PARTY,
                params: {
                  rewardAccountHex:
                    'f123456789012345678901234567890123456789012345678901234567',
                },
              },
              poolOwners: [
                {
                  type: PoolOwnerType.DEVICE_OWNED,
                  params: {
                    stakingPath: [0x8000073c, 0x80000717, 0x80000000, 2, 0],
                  },
                },
              ],
              relays: [],
            },
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.POOL_REGISTRATION_AS_OWNER,
    )
  })

  it('infers pool operator mode from a single pool registration certificate', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        certificates: [
          {
            type: CertificateType.STAKE_POOL_REGISTRATION,
            params: {
              poolKey: {
                type: PoolKeyType.DEVICE_OWNED,
                params: {
                  path: [0x8000073d, 0x80000717, 0x80000000, 0],
                },
              },
              vrfKeyHashHex:
                '0123456789012345678901234567890123456789012345678901234567890123',
              pledge: 0,
              cost: 0,
              margin: {
                numerator: 0,
                denominator: 1,
              },
              rewardAccount: {
                type: PoolRewardAccountType.THIRD_PARTY,
                params: {
                  rewardAccountHex:
                    'f123456789012345678901234567890123456789012345678901234567',
                },
              },
              poolOwners: [],
              relays: [],
            },
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.POOL_REGISTRATION_AS_OPERATOR,
    )
  })

  it('infers pool payer mode from a single pool registration certificate', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        certificates: [
          {
            type: CertificateType.STAKE_POOL_REGISTRATION,
            params: {
              poolKey: {
                type: PoolKeyType.THIRD_PARTY,
                params: {
                  keyHashHex:
                    '13381d918ec0283ceeff60f7f4fc21e1540e053ccf8a77307a7a32ad',
                },
              },
              vrfKeyHashHex:
                '0123456789012345678901234567890123456789012345678901234567890123',
              pledge: 0,
              cost: 0,
              margin: {
                numerator: 0,
                denominator: 1,
              },
              rewardAccount: {
                type: PoolRewardAccountType.THIRD_PARTY,
                params: {
                  rewardAccountHex:
                    'f123456789012345678901234567890123456789012345678901234567',
                },
              },
              poolOwners: [],
              relays: [],
            },
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.POOL_REGISTRATION_AS_PAYER,
    )
  })

  it('infers pool retirement payer mode from a hash pool key', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        certificates: [
          {
            type: CertificateType.STAKE_POOL_RETIREMENT,
            params: {
              poolKeyHash:
                '13381d918ec0283ceeff60f7f4fc21e1540e053ccf8a77307a7a32ad',
              retirementEpoch: 42,
            },
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.POOL_RETIREMENT_AS_PAYER,
    )
  })

  it('infers ordinary mode from a path pool key retirement', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        certificates: [
          {
            type: CertificateType.STAKE_POOL_RETIREMENT,
            params: {
              poolKeyPath: [0x8000073d, 0x80000717, 0x80000000, 0x80000000],
              retirementEpoch: 42,
            },
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.ORDINARY_TRANSACTION,
    )
  })

  it('throws when path and hash pool key retirements are mixed', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            certificates: [
              {
                type: CertificateType.STAKE_POOL_RETIREMENT,
                params: {
                  poolKeyPath: [0x8000073d, 0x80000717, 0x80000000, 0x80000000],
                  retirementEpoch: 42,
                },
              },
              {
                type: CertificateType.STAKE_POOL_RETIREMENT,
                params: {
                  poolKeyHash:
                    '13381d918ec0283ceeff60f7f4fc21e1540e053ccf8a77307a7a32ad',
                  retirementEpoch: 42,
                },
              },
            ],
          },
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('throws when a hash pool key retirement has another certificate', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            certificates: [
              {
                type: CertificateType.STAKE_POOL_RETIREMENT,
                params: {
                  poolKeyHash:
                    '13381d918ec0283ceeff60f7f4fc21e1540e053ccf8a77307a7a32ad',
                  retirementEpoch: 42,
                },
              },
              {
                type: CertificateType.STAKE_REGISTRATION,
                params: {
                  stakeCredential: {
                    type: CredentialParamsType.KEY_PATH,
                    keyPath: [0x8000073c, 0x80000717, 0x80000000, 2, 0],
                  },
                },
              },
            ],
          },
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('throws when the mode cannot be determined automatically', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: baseTx,
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('throws when ordinary and multisig witness paths are mixed', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: baseTx,
          additionalWitnessPaths: [
            [0x8000073c, 0x80000717, 0x80000000, 0, 0],
            [0x8000073e, 0x80000717, 0x80000000, 0, 0],
          ],
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('throws when body and witness-path inference disagree', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            outputs: [deviceOwnedOutput],
          },
          additionalWitnessPaths: [[0x8000073e, 0x80000717, 0x80000000, 0, 0]],
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('does not guess when an explicit mode is provided', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            withdrawals: [
              {
                amount: 1,
                stakeCredential: {
                  type: CredentialParamsType.SCRIPT_HASH,
                  scriptHashHex:
                    '01234567890123456789012345678901234567890123456789012345',
                },
              },
            ],
          },
          signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
        }),
      InvalidDataReason.SIGN_MODE_ORDINARY__WITHDRAWAL_ONLY_AS_PATH,
    )
  })

  it('accepts explicitly provided unrestricted signing mode', () => {
    const parsed = parseSignTransactionRequest({
      tx: baseTx,
      signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    )
  })

  it('unrestricted mode rejects transactions without inputs', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            inputs: [],
          },
          signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
        }),
      InvalidDataReason.INPUTS_EMPTY,
    )
  })

  it('unrestricted mode allows collateral inputs', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        collateralInputs: [
          {
            txHashHex:
              '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b7',
            outputIndex: 1,
            path: null,
          },
        ],
      },
      signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    )
  })

  it('unrestricted mode allows reference inputs', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        referenceInputs: [
          {
            txHashHex:
              '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b7',
            outputIndex: 2,
            path: null,
          },
        ],
      },
      signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    )
  })

  it('unrestricted mode allows required signers', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        requiredSigners: [
          {
            type: TxRequiredSignerType.PATH,
            path: [0x8000073c, 0x80000717, 0x80000000, 0, 0],
          },
        ],
      },
      signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    )
  })

  it('unrestricted mode allows script hash withdrawals', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        withdrawals: [
          {
            amount: 1,
            stakeCredential: {
              type: CredentialParamsType.SCRIPT_HASH,
              scriptHashHex:
                '01234567890123456789012345678901234567890123456789012345',
            },
          },
        ],
      },
      signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    )
  })

  it('unrestricted mode allows key hash withdrawals', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        withdrawals: [
          {
            amount: 1,
            stakeCredential: {
              type: CredentialParamsType.KEY_HASH,
              keyHashHex:
                '01234567890123456789012345678901234567890123456789012345',
            },
          },
        ],
      },
      signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.UNRESTRICTED_TRANSACTION,
    )
  })

  it('unrestricted mode denies pool registration certificates', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            certificates: [
              {
                type: CertificateType.STAKE_POOL_REGISTRATION,
                params: {
                  poolKey: {
                    type: PoolKeyType.THIRD_PARTY,
                    params: {
                      keyHashHex:
                        '01234567890123456789012345678901234567890123456789012345',
                    },
                  },
                  vrfKeyHashHex:
                    '0123456789012345678901234567890123456789012345678901234567890123',
                  pledge: 0,
                  cost: 0,
                  margin: {
                    numerator: 0,
                    denominator: 1,
                  },
                  rewardAccount: {
                    type: PoolRewardAccountType.THIRD_PARTY,
                    params: {
                      rewardAccountHex:
                        'f123456789012345678901234567890123456789012345678901234567',
                    },
                  },
                  poolOwners: [],
                  relays: [],
                },
              },
            ],
          },
          signingMode: TransactionSigningMode.UNRESTRICTED_TRANSACTION,
        }),
      InvalidDataReason.SIGN_MODE_UNRESTRICTED__POOL_REGISTRATION_NOT_ALLOWED,
    )
  })

  it('mixed ordinary and multisig witness paths still throw with explicit-only unrestricted mode', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: baseTx,
          additionalWitnessPaths: [
            [0x8000073c, 0x80000717, 0x80000000, 0, 0],
            [0x8000073e, 0x80000717, 0x80000000, 0, 0],
          ],
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('body and witness-path mode disagreement still throws with explicit-only unrestricted mode', () => {
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            outputs: [deviceOwnedOutput],
          },
          additionalWitnessPaths: [[0x8000073e, 0x80000717, 0x80000000, 0, 0]],
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('infers ordinary mode for a sub-transaction body', () => {
    const parsed = parseSignSubTransactionRequest({
      tx: {...baseSubTx, outputs: [deviceOwnedOutput]},
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.ORDINARY_TRANSACTION,
    )
    expect(parsed.bodyKind).to.equal(TxBodyKind.SUB_TRANSACTION)
    expect(parsed.tx.fee).to.equal(null)
  })

  it('rejects a fee in a sub-transaction body', () => {
    expectInvalidData(
      () =>
        parseSignSubTransactionRequest({
          tx: {...baseSubTx, fee: 42} as SubTransaction,
          signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
        }),
      InvalidDataReason.SUB_TRANSACTION_FEE_NOT_ALLOWED,
    )
  })

  it('rejects an explicit pool signing mode for a sub-transaction body', () => {
    expectInvalidData(
      () =>
        parseSignSubTransactionRequest({
          tx: baseSubTx,
          signingMode: TransactionSigningMode.POOL_REGISTRATION_AS_OWNER,
        }),
      InvalidDataReason.SUB_TRANSACTION_POOL_SIGNING_MODE_NOT_ALLOWED,
    )
  })

  it('needs the Plutus mode for a script data hash in a sub-transaction body', () => {
    const tx: SubTransaction = {
      ...baseSubTx,
      scriptDataHashHex:
        '0123456789012345678901234567890123456789012345678901234567890123',
    }
    for (const signingMode of [
      TransactionSigningMode.ORDINARY_TRANSACTION,
      TransactionSigningMode.MULTISIG_TRANSACTION,
    ]) {
      expectInvalidData(
        () => parseSignSubTransactionRequest({tx, signingMode}),
        InvalidDataReason.SUB_TRANSACTION_SCRIPT_DATA_HASH_NOT_ALLOWED,
      )
    }
    expect(parseSignSubTransactionRequest({tx}).signingMode).to.equal(
      TransactionSigningMode.PLUTUS_TRANSACTION,
    )
  })

  it('rejects an inferred pool signing mode for a sub-transaction body', () => {
    expectInvalidData(
      () =>
        parseSignSubTransactionRequest({
          tx: {
            ...baseSubTx,
            certificates: [
              {
                type: CertificateType.STAKE_POOL_RETIREMENT,
                params: {
                  poolKeyHash:
                    '13381d918ec0283ceeff60f7f4fc21e1540e053ccf8a77307a7a32ad',
                  retirementEpoch: 42,
                },
              },
            ],
          },
        }),
      InvalidDataReason.SUB_TRANSACTION_POOL_SIGNING_MODE_NOT_ALLOWED,
    )
  })

  it('uses only accounts given by path in direct deposits and account balance intervals as a signing mode signal', () => {
    const [pathDeposit, ...hashDeposits] = directDepositsAllCredentials
    const [keyHashInterval, pathInterval, ...hashIntervals] =
      accountBalanceIntervalsAllTypes
    const parse = (
      fields: Partial<Transaction>,
      signingMode?: TransactionSigningMode,
      additionalWitnessPaths: number[][] = [],
    ) =>
      parseSignTransactionRequest({
        tx: {
          ...baseTx,
          inputs: baseTx.inputs.map((input) => ({...input, path: null})),
          ...fields,
        },
        signingMode,
        additionalWitnessPaths,
      }).signingMode

    const pathCases: Array<[Partial<Transaction>, InvalidDataReason]> = [
      [
        {directDeposits: [pathDeposit]},
        InvalidDataReason.SIGN_MODE_MULTISIG__DIRECT_DEPOSIT_AS_PATH_NOT_ALLOWED,
      ],
      [
        {accountBalanceIntervals: [pathInterval]},
        InvalidDataReason.SIGN_MODE_MULTISIG__ACCOUNT_BALANCE_INTERVAL_AS_PATH_NOT_ALLOWED,
      ],
      [
        {startingAccountBalanceIntervals: [pathInterval]},
        InvalidDataReason.SIGN_MODE_MULTISIG__ACCOUNT_BALANCE_INTERVAL_AS_PATH_NOT_ALLOWED,
      ],
    ]
    for (const [fields, multisigReason] of pathCases) {
      expect(parse(fields)).to.equal(
        TransactionSigningMode.ORDINARY_TRANSACTION,
      )
      expectInvalidData(
        () => parse(fields, TransactionSigningMode.MULTISIG_TRANSACTION),
        multisigReason,
      )
    }

    const hashFields: Partial<Transaction> = {
      directDeposits: hashDeposits,
      accountBalanceIntervals: [keyHashInterval, ...hashIntervals],
      startingAccountBalanceIntervals: hashIntervals,
    }
    expect(
      parse(hashFields, undefined, [str_to_path("1854'/1815'/0'/0/0")]),
    ).to.equal(TransactionSigningMode.MULTISIG_TRANSACTION)
    expectInvalidData(
      () => parse(hashFields),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('pool modes reject sub-transactions, required top-level guards, direct deposits and account balance intervals', () => {
    const cases: Array<
      [SignTxTestCase, InvalidDataReason, InvalidDataReason, InvalidDataReason]
    > = [
      [
        poolRegistrationOwnerTestCases[0],
        InvalidDataReason.SIGN_MODE_POOL_OWNER__SUB_TRANSACTIONS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__DIRECT_DEPOSITS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      ],
      [
        poolRegistrationOperatorTestCases[0],
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__SUB_TRANSACTIONS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__DIRECT_DEPOSITS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      ],
      [
        poolRegistrationPayerTestCases[0],
        InvalidDataReason.SIGN_MODE_POOL_PAYER__SUB_TRANSACTIONS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__DIRECT_DEPOSITS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      ],
      [
        poolRetirementPayerTestCases[0],
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__SUB_TRANSACTIONS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__DIRECT_DEPOSITS_NOT_ALLOWED,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      ],
    ]
    for (const [
      {tx, signingMode},
      subTransactionsReason,
      directDepositsReason,
      accountBalanceIntervalsReason,
    ] of cases) {
      // the sub-transaction body has the network of the transaction and inputs
      // without paths, so that the parsing accepts it
      const subTransaction = {
        body: {
          network: tx.network,
          inputs: tx.inputs.map((input) => ({...input, path: null})),
          outputs: tx.outputs,
        },
        witnessSetHex: 'a0',
      }
      expectInvalidData(
        () =>
          parseSignTransactionRequest({
            tx: {...tx, subTransactions: [subTransaction]},
            signingMode,
          }),
        subTransactionsReason,
      )
      expectInvalidData(
        () =>
          parseSignTransactionRequest({
            tx: {
              ...tx,
              requiredTopLevelGuards: [requiredTopLevelGuard],
            } as Transaction,
            signingMode,
          }),
        // a transaction body has no required top-level guards in any mode
        InvalidDataReason.TX_REQUIRED_TOP_LEVEL_GUARDS_NOT_ALLOWED,
      )
      expectInvalidData(
        () =>
          parseSignTransactionRequest({
            tx: {...tx, directDeposits: directDepositsAllCredentials},
            signingMode,
          }),
        directDepositsReason,
      )
      for (const field of [
        'accountBalanceIntervals',
        'startingAccountBalanceIntervals',
      ]) {
        expectInvalidData(
          () =>
            parseSignTransactionRequest({
              tx: {...tx, [field]: accountBalanceIntervalsAllTypes},
              signingMode,
            }),
          accountBalanceIntervalsReason,
        )
      }
    }
  })

  const keyHashWithdrawal = {
    stakeCredential: {
      type: CredentialParamsType.KEY_HASH,
      keyHashHex: '1d227aefa4b773149170885aadba30aab3127cc611ddbc4999def61c',
    },
    amount: 10,
  } as const

  const thirdPartySubTx: SubTransaction = {
    ...baseSubTx,
    outputs: [thirdPartyOutput, deviceOwnedOutput],
    referenceInputs: baseTx.inputs,
    certificates: [
      {
        type: CertificateType.STAKE_REGISTRATION_CONWAY,
        params: {
          stakeCredential: {
            type: CredentialParamsType.KEY_HASH,
            keyHashHex:
              '14c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124',
          },
          deposit: 2000000,
        },
      },
      {
        type: CertificateType.STAKE_POOL_RETIREMENT,
        params: {
          poolKeyHash:
            'f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb4973',
          retirementEpoch: 10,
        },
      },
    ],
    withdrawals: [
      {
        stakeCredential: {
          type: CredentialParamsType.SCRIPT_HASH,
          scriptHashHex:
            '64640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c',
        },
        amount: 1000,
      },
    ],
    requiredSigners: [
      {
        type: TxRequiredSignerType.HASH,
        hashHex: '14c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124',
      },
    ],
    votingProcedures: [
      {
        voter: {
          type: VoterType.DREP_SCRIPT_HASH,
          scriptHashHex:
            '7afd028b504c3668102b129b37a86c09a2872f76741dc7a68e2149c8',
        },
        votes: [
          {
            govActionId: {
              txHashHex:
                '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b7',
              govActionIndex: 4,
            },
            votingProcedure: {vote: VoteOption.NO},
          },
        ],
      },
    ],
    requiredTopLevelGuards: [requiredTopLevelGuard],
  }

  it('accepts third-party elements in a sub-transaction body in ordinary mode', () => {
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        outputs: [deviceOwnedOutput],
        subTransactions: [{body: thirdPartySubTx, witnessSetHex: 'a0'}],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.ORDINARY_TRANSACTION,
    )
  })

  it('accepts an own output in a sub-transaction body in multisig mode', () => {
    const parsed = parseSignTransactionRequest({
      signingMode: TransactionSigningMode.MULTISIG_TRANSACTION,
      tx: {
        ...baseTx,
        subTransactions: [
          {
            body: {...baseSubTx, outputs: [deviceOwnedOutput]},
            witnessSetHex: 'a0',
          },
        ],
      },
    })

    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.MULTISIG_TRANSACTION,
    )
  })

  it('infers the signing mode only from the transaction body', () => {
    // Plutus-only fields and script credentials in the sub-transaction body
    // are not signals
    const parsed = parseSignTransactionRequest({
      tx: {
        ...baseTx,
        outputs: [deviceOwnedOutput],
        subTransactions: [
          {
            body: {
              ...thirdPartySubTx,
              scriptDataHashHex:
                '0123456789012345678901234567890123456789012345678901234567890123',
            },
            witnessSetHex: 'a0',
          },
        ],
      },
    })
    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.ORDINARY_TRANSACTION,
    )

    // an own output in the sub-transaction body is not a signal
    expectInvalidData(
      () =>
        parseSignTransactionRequest({
          tx: {
            ...baseTx,
            subTransactions: [
              {
                body: {...baseSubTx, outputs: [deviceOwnedOutput]},
                witnessSetHex: 'a0',
              },
            ],
          },
        }),
      InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE,
    )
  })

  it('does not apply the signing mode rules to a sub-transaction body', () => {
    const parsed = parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {
        ...baseTx,
        subTransactions: [
          {
            body: {...baseSubTx, withdrawals: [keyHashWithdrawal]},
            witnessSetHex: 'a0',
          },
        ],
      },
    })

    expect(parsed.tx.subTransactions[0].body.withdrawals).to.have.length(1)
  })

  it('applies the signing mode rules to a sub-transaction body signed alone', () => {
    expectInvalidData(
      () =>
        parseSignSubTransactionRequest({
          signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
          tx: {...baseSubTx, withdrawals: [keyHashWithdrawal]},
        }),
      InvalidDataReason.SIGN_MODE_ORDINARY__WITHDRAWAL_ONLY_AS_PATH,
    )

    const parsed = parseSignSubTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {
        ...baseSubTx,
        withdrawals: [
          {
            stakeCredential: {
              type: CredentialParamsType.KEY_PATH,
              keyPath: [0x8000073c, 0x80000717, 0x80000000, 2, 0],
            },
            amount: 10,
          },
        ],
      },
    })
    expect(parsed.signingMode).to.equal(
      TransactionSigningMode.ORDINARY_TRANSACTION,
    )
  })
})
