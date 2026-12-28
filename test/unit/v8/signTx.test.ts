import {expect} from 'chai'

import {serializeApdu} from '../../../src/interactions/v8/common/apdu'
import {buildSignTxInit} from '../../../src/interactions/v8/commandBuilder'
import {
  parseSignSubTransactionRequest,
  parseSignTransactionRequest,
} from '../../../src/parsing/transaction'
import {
  AccountBalanceIntervalType,
  CertificateType,
  CredentialParamsType,
  RequiredSignersFormat,
  TransactionSigningMode,
  TxAuxiliaryDataType,
  TxOutputDestinationType,
  TxRequiredSignerType,
} from '../../../src/types/public'
import type {
  AccountBalanceInterval,
  NestedSubTransaction,
} from '../../../src/types/public'
import {sendSignTx} from '../../../src/interactions/v8/commandSender'
import {yieldValue} from '../../test_utils'
import {serializeTransactionRaw} from '../../../src/interactions/v8/serialization/tx'
import {signTransaction} from '../../../src/interactions/v8/signTx'
import {gatherWitnessPaths} from '../../../src/interactions/common/witnessPaths'
import {str_to_path} from '../../../src/utils/address'
import {
  alonzoExpectedChunkApdusHex,
  alonzoExpectedInitApduHex,
  alonzoExpectedWitnessApdusHex,
  alonzoExpectedWitnessPaths,
  alonzoTrezorRawTxHex,
  babbageOrdinaryExpectedChunkApdusHex,
  babbageOrdinaryExpectedInitApduHex,
  babbageOrdinaryExpectedInitApduWithEmptyCountsHex,
  babbageOrdinaryExpectedWitnessApdusHex,
  babbageOrdinaryExpectedWitnessPaths,
  babbageOrdinaryRawTxHex,
  babbagePlutusExpectedChunkApdusHex,
  babbagePlutusExpectedInitApduHex,
  babbagePlutusExpectedWitnessApdusHex,
  babbagePlutusExpectedWitnessPaths,
  babbagePlutusRawTxHex,
  cip36DelegationsAuxDataResponseHex,
  cip36DelegationsExpectedAuxDelegationApdusHex,
  cip36DelegationsExpectedAuxInitApduHex,
  cip36DelegationsExpectedChunkApdusHex,
  cip36DelegationsExpectedInitApduHex,
  cip36DelegationsExpectedWitnessApdusHex,
  cip36DelegationsExpectedWitnessPaths,
  cip36DelegationsRawTxHex,
  cip36VoteKeyHexAuxDataResponseHex,
  cip36VoteKeyHexExpectedAuxInitApduHex,
  cip36VoteKeyHexExpectedChunkApdusHex,
  cip36VoteKeyHexExpectedInitApduHex,
  cip36VoteKeyHexExpectedWitnessApdusHex,
  cip36VoteKeyHexExpectedWitnessPaths,
  cip36VoteKeyHexRawTxHex,
  parsedAlonzoTrezorSignTxRequest,
  parsedBabbageOrdinarySignTxRequest,
  parsedBabbagePlutusSignTxRequest,
  parsedCIP36DelegationsSignTxRequest,
  parsedCIP36VoteKeyHexSignTxRequest,
  serializeBuiltAuxDelegationApdusHex,
  serializeBuiltAuxInitApduHex,
  serializeBuiltChunkApdusHex,
  serializeBuiltInitApduHex,
  serializeBuiltWitnessApdusHex,
  v8AppVersion,
  v9AppVersion,
  parsedSubTransactionAndGuardsSignTxRequest,
  subTransactionAndGuardsExpectedInitApduHex,
  subTransactionAndGuardsExpectedWitnessPaths,
  subTransactionAndGuardsRawTxHex,
  parsedSubTransactionWithKeyPathsSignTxRequest,
  subTransactionWithKeyPathsRawTxHex,
} from '../__fixtures__/v8/signTx'
import {testsCVoteRegistrationCIP36} from '../../../test/integration/__fixtures__/signTxCVote'
import {
  accountBalanceIntervalsAllTypes,
  directDepositsAllCredentials,
  inputs,
  outputs,
} from '../../../test/integration/__fixtures__/txElements'

function exhaustSender(
  request: typeof parsedAlonzoTrezorSignTxRequest,
  witnessPaths: typeof alonzoExpectedWitnessPaths,
  responses: Buffer[],
) {
  const interaction = sendSignTx(v8AppVersion, request, witnessPaths)
  const yieldedHex: string[] = []

  let step = interaction.next()
  for (let i = 0; !step.done; i++) {
    yieldedHex.push(serializeApdu(yieldValue(step)).toString('hex'))
    step = interaction.next(responses[i] ?? Buffer.alloc(0))
  }

  return {yieldedHex, result: step.value}
}

function exhaustSignTransaction(
  request: typeof parsedCIP36VoteKeyHexSignTxRequest,
  responses: Buffer[],
) {
  const interaction = signTransaction(
    {major: 8, minor: 0, patch: 0, flags: {isDebug: false, isAppXS: false}},
    request,
  )

  let step = interaction.next()
  for (let i = 0; !step.done; i++) {
    step = interaction.next(responses[i] ?? Buffer.alloc(0))
  }

  return step.value
}

describe('v8 signTx', () => {
  it('serializes the Alonzo trezor-parity raw tx like the Python fixture', () => {
    expect(
      serializeTransactionRaw(
        v8AppVersion,
        parsedAlonzoTrezorSignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(alonzoTrezorRawTxHex)
  })

  it('serializes the Babbage plutus raw tx like the Python fixture', () => {
    expect(
      serializeTransactionRaw(
        v8AppVersion,
        parsedBabbagePlutusSignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(babbagePlutusRawTxHex)
  })

  it('serializes the Babbage ordinary raw tx like the Python fixture', () => {
    expect(
      serializeTransactionRaw(
        v8AppVersion,
        parsedBabbageOrdinarySignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(babbageOrdinaryRawTxHex)
  })

  it('serializes the CIP36 vote-key-hex raw tx like the Python fixture', () => {
    expect(
      serializeTransactionRaw(
        v8AppVersion,
        parsedCIP36VoteKeyHexSignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(cip36VoteKeyHexRawTxHex)
  })

  it('serializes the CIP36 delegations raw tx like the Python fixture', () => {
    expect(
      serializeTransactionRaw(
        v8AppVersion,
        parsedCIP36DelegationsSignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(cip36DelegationsRawTxHex)
  })

  it('builds the Alonzo trezor-parity APDUs like the Python fixture', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedAlonzoTrezorSignTxRequest,
        alonzoExpectedWitnessPaths,
      ),
    ).to.equal(alonzoExpectedInitApduHex)
    expect(
      serializeBuiltChunkApdusHex(parsedAlonzoTrezorSignTxRequest),
    ).to.deep.equal(alonzoExpectedChunkApdusHex)
    expect(
      serializeBuiltWitnessApdusHex(alonzoExpectedWitnessPaths),
    ).to.deep.equal(alonzoExpectedWitnessApdusHex)
  })

  it('builds the Babbage plutus APDUs like the Python fixture', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedBabbagePlutusSignTxRequest,
        babbagePlutusExpectedWitnessPaths,
      ),
    ).to.equal(babbagePlutusExpectedInitApduHex)
    expect(
      serializeBuiltChunkApdusHex(parsedBabbagePlutusSignTxRequest),
    ).to.deep.equal(babbagePlutusExpectedChunkApdusHex)
    expect(
      serializeBuiltWitnessApdusHex(babbagePlutusExpectedWitnessPaths),
    ).to.deep.equal(babbagePlutusExpectedWitnessApdusHex)
  })

  it('builds the Babbage ordinary APDUs like the Python fixture', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedBabbageOrdinarySignTxRequest,
        babbageOrdinaryExpectedWitnessPaths,
      ),
    ).to.equal(babbageOrdinaryExpectedInitApduHex)
    expect(
      serializeBuiltChunkApdusHex(parsedBabbageOrdinarySignTxRequest),
    ).to.deep.equal(babbageOrdinaryExpectedChunkApdusHex)
    expect(
      serializeBuiltWitnessApdusHex(babbageOrdinaryExpectedWitnessPaths),
    ).to.deep.equal(babbageOrdinaryExpectedWitnessApdusHex)
  })

  it('serializes the sub-transaction and guards raw tx like the app Python builder', () => {
    expect(
      serializeTransactionRaw(
        v9AppVersion,
        parsedSubTransactionAndGuardsSignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(subTransactionAndGuardsRawTxHex)
  })

  it('serializes the key paths of a sub-transaction body', () => {
    expect(
      serializeTransactionRaw(
        v9AppVersion,
        parsedSubTransactionWithKeyPathsSignTxRequest.tx,
      ).toString('hex'),
    ).to.equal(subTransactionWithKeyPathsRawTxHex)
  })

  const serializeWithSubTransaction = (
    subTransaction: Omit<NestedSubTransaction, 'body'> & {
      body?: Partial<NestedSubTransaction['body']>
    },
    tagCborSets = false,
  ) =>
    serializeTransactionRaw(
      v9AppVersion,
      parseSignTransactionRequest({
        signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
        options: {tagCborSets},
        tx: {
          network: {networkId: 0, protocolMagic: 1},
          inputs: [inputs.utxoShelley],
          outputs: [outputs.externalShelleyEnterpriseTestnet],
          fee: 42,
          subTransactions: [
            {
              ...subTransaction,
              body: {
                network: {networkId: 0, protocolMagic: 1},
                inputs: [inputs.utxoShelleyTestnetNoPath],
                outputs: [outputs.externalShelleyEnterpriseTestnet],
                ...subTransaction.body,
              },
            },
          ],
        },
      }).tx,
    ).toString('hex')

  it('serializes the auxiliary data of a sub-transaction like the app Python builder', () => {
    // case Sign_tx_with_sub_transaction_with_aux_data of the app
    expect(
      serializeWithSubTransaction({
        body: {
          auxiliaryData: {
            type: TxAuxiliaryDataType.ARBITRARY_HASH,
            params: {
              hashHex:
                '008fc49abb82209dd83552da904ec65de06f43e63f01698c1122f76c6118af2a',
            },
          },
        },
        tagCborSets: true,
        witnessSetHex:
          'a100d90102818258209191069e53fa8cb7197f324a420e730230245de8e5f01eef0be5dd9cccf7c7e2584006ddaeb51ae3dc28966b41ced9647ab29bec1d2ad4eafdc351899d4bb84e74d74b06865f8dfb557d1bd687a7ee615ad894dcc4f9fa440a01a37d7d4a99e7c90d',
        auxiliaryDataHex:
          'd90103a100a201a2616124617a011902a2a1636d7367826568656c6c6f6f7375622d7472616e73616374696f6e',
      }),
    ).to.equal(
      '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b700000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a013f00000000000000010001000101000000000200008fc49abb82209dd83552da904ec65de06f43e63f01698c1122f76c6118af2a01000001000000000001010100000000010100000000000000000000b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000006ba100d90102818258209191069e53fa8cb7197f324a420e730230245de8e5f01eef0be5dd9cccf7c7e2584006ddaeb51ae3dc28966b41ced9647ab29bec1d2ad4eafdc351899d4bb84e74d74b06865f8dfb557d1bd687a7ee615ad894dcc4f9fa440a01a37d7d4a99e7c90d02002dd90103a100a201a2616124617a011902a2a1636d7367826568656c6c6f6f7375622d7472616e73616374696f6e',
    )
  })

  it('serializes the credentials encoding of a sub-transaction like the app Python builder', () => {
    // case Sign_tx_with_sub_transaction_with_guards of the app
    expect(
      serializeWithSubTransaction({
        body: {
          requiredSigners: [
            {
              type: TxRequiredSignerType.HASH,
              hashHex:
                '14c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124',
            },
            {
              type: TxRequiredSignerType.SCRIPT_HASH,
              hashHex:
                '0241f2d196f52a92fbd2183d03b370c30b6960cfdeae364ffabac889',
            },
          ],
          requiredSignersFormat: RequiredSignersFormat.CREDENTIALS,
        },
        tagCborSets: true,
        witnessSetHex: 'a0',
      }),
    ).to.equal(
      '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b700000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a00bf00000000000000010001000101000000000101000001000000020101010100000000010100000000000000000000b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e10000010100000114c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124020241f2d196f52a92fbd2183d03b370c30b6960cfdeae364ffabac8890001a001',
    )
  })

  it('serializes direct deposits', () => {
    // cases Sign_tx_with_direct_deposits and
    // Sign_tx_with_sub_transaction_with_direct_deposits of the app
    const request = parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {
        network: {networkId: 0, protocolMagic: 1},
        inputs: [inputs.utxoShelleyTestnet],
        outputs: [outputs.externalShelleyEnterpriseTestnet],
        fee: 42,
        ttl: 10,
        directDeposits: directDepositsAllCredentials,
      },
    })
    expect(
      serializeTransactionRaw(v9AppVersion, request.tx).toString('hex'),
    ).to.equal(
      'b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a000000000000000a00000000000003e802058000073c80000717800000000000000200000000000000000000000000f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb4973000000012a05f2000164640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c',
    )
    // a direct deposit needs no witness
    expect(gatherWitnessPaths(request)).to.deep.equal([
      str_to_path("1852'/1815'/0'/0/0"),
    ])
    expect(
      serializeWithSubTransaction({
        body: {directDeposits: directDepositsAllCredentials},
        tagCborSets: true,
        witnessSetHex: 'a0',
      }),
    ).to.equal(
      '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b700000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a00ed00000000000000010001000101000000000101000001000000000001010100000000010100000000000300000000b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e100000101000000000000000003e802058000073c80000717800000000000000200000000000000000000000000f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb4973000000012a05f2000164640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c0001a001',
    )
  })

  it('serializes account balance intervals', () => {
    // case Sign_tx_with_account_balance_intervals of the app
    const [, {stakeCredential: keyPath}, , {stakeCredential: scriptHash}] =
      accountBalanceIntervalsAllTypes
    const startingAccountBalanceIntervals: AccountBalanceInterval[] = [
      {
        stakeCredential: keyPath,
        type: AccountBalanceIntervalType.EXACT,
        balance: 7000000,
      },
      {
        stakeCredential: scriptHash,
        type: AccountBalanceIntervalType.BOTH_BOUNDS,
        lowerBound: 1,
        upperBound: 5000000000,
      },
    ]
    const request = parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      tx: {
        network: {networkId: 0, protocolMagic: 1},
        inputs: [inputs.utxoShelleyTestnet],
        outputs: [outputs.externalShelleyEnterpriseTestnet],
        fee: 42,
        ttl: 10,
        directDeposits: directDepositsAllCredentials.slice(0, 1),
        accountBalanceIntervals: accountBalanceIntervalsAllTypes,
        startingAccountBalanceIntervals,
      },
    })
    expect(
      serializeTransactionRaw(v9AppVersion, request.tx).toString('hex'),
    ).to.equal(
      'b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a000000000000000a00000000000003e802058000073c800007178000000000000002000000000000000000000000000014c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f11240100000000004c4b4002058000073c8000071780000000000000020000000002000000000098968000f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb49730300000000004c4b4000000000009896800164640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c0000000000006acfc002058000073c80000717800000000000000200000000030000000000000001000000012a05f2000164640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c',
    )
    // an account balance interval needs no witness
    expect(gatherWitnessPaths(request)).to.deep.equal([
      str_to_path("1852'/1815'/0'/0/0"),
    ])
    expect(
      serializeWithSubTransaction({
        body: {accountBalanceIntervals: accountBalanceIntervalsAllTypes},
        tagCborSets: true,
        witnessSetHex: 'a0',
      }),
    ).to.equal(
      '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b700000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a011e00000000000000010001000101000000000101000001000000000001010100000000010100000000000000040000b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e10000010100000000000000000000000014c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f11240100000000004c4b4002058000073c8000071780000000000000020000000002000000000098968000f61c42cbf7c8c53af3f520508212ad3e72f674f957fe23ff0acb49730300000000004c4b4000000000009896800164640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c0001a001',
    )
  })

  it('serializes an untagged sub-transaction in a tagged tx like the app Python builder', () => {
    // case Sign_tx_with_untagged_sub_transaction_in_tagged_tx of the app
    expect(
      serializeWithSubTransaction(
        {
          tagCborSets: false,
          witnessSetHex:
            'a100d90102818258209191069e53fa8cb7197f324a420e730230245de8e5f01eef0be5dd9cccf7c7e258405f742e964846fc6baaeeb23e2c84f3160d1d22b9233160fb1d8ef401fcb7010b0fa9372aeb11105662a943ed0f4833776942f10c46572dd0d7466abea5d82a0d',
        },
        true,
      ),
    ).to.equal(
      '3b40265111d8bb3c3c608d95b3a0bf83461ace32d79336579a1939b3aad1c0b700000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000000000000000002a00ef00000000000000000001000101000000000101000001000000000001010100000000010100000000000000000000b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e1000001010000006ba100d90102818258209191069e53fa8cb7197f324a420e730230245de8e5f01eef0be5dd9cccf7c7e258405f742e964846fc6baaeeb23e2c84f3160d1d22b9233160fb1d8ef401fcb7010b0fa9372aeb11105662a943ed0f4833776942f10c46572dd0d7466abea5d82a0d01',
    )
  })

  it('serializes tagged and untagged sub-transactions in order like the app Python builder', () => {
    const network = {networkId: 0, protocolMagic: 1}
    const txHashHex =
      '1aed29203ce182d05b6a02ddec2c5066df2c96d0c5de22e2c641199025edc70c'
    const output = (amount: number) => ({
      amount,
      destination: {
        type: TxOutputDestinationType.THIRD_PARTY as const,
        params: {
          addressHex:
            '60dbdb6806416eb1771e853858591359fd70bade8a2a9cc7ff152b7239',
        },
      },
    })
    const subTransaction = (outputIndex: number, tagCborSets?: boolean) => ({
      body: {
        network,
        inputs: [{txHashHex, outputIndex, path: null}],
        outputs: [output(50000000)],
      },
      tagCborSets,
      witnessSetHex: 'a0',
    })
    const request = parseSignTransactionRequest({
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      options: {tagCborSets: true},
      tx: {
        network,
        inputs: [
          {
            txHashHex,
            outputIndex: 7,
            path: str_to_path("1852'/1815'/0'/0/0"),
          },
        ],
        outputs: [output(49800000)],
        fee: 200000,
        subTransactions: [
          subTransaction(5),
          subTransaction(6, false),
          subTransaction(4),
        ],
      },
    })

    // case Sign_tx_with_tagged_and_untagged_sub_transactions of the app
    expect(
      serializeTransactionRaw(v9AppVersion, request.tx).toString('hex'),
    ).to.equal(
      '1aed29203ce182d05b6a02ddec2c5066df2c96d0c5de22e2c641199025edc70c00000007002d01001d60dbdb6806416eb1771e853858591359fd70bade8a2a9cc7ff152b72390000000002f7e34000010100000000000000030d400085000000000000000100010001010000000001010000010000000000010101000000000101000000000000000000001aed29203ce182d05b6a02ddec2c5066df2c96d0c5de22e2c641199025edc70c00000005002d01001d60dbdb6806416eb1771e853858591359fd70bade8a2a9cc7ff152b72390000000002faf08000010100000001a0010085000000000000000000010001010000000001010000010000000000010101000000000101000000000000000000001aed29203ce182d05b6a02ddec2c5066df2c96d0c5de22e2c641199025edc70c00000006002d01001d60dbdb6806416eb1771e853858591359fd70bade8a2a9cc7ff152b72390000000002faf08000010100000001a0010085000000000000000100010001010000000001010000010000000000010101000000000101000000000000000000001aed29203ce182d05b6a02ddec2c5066df2c96d0c5de22e2c641199025edc70c00000004002d01001d60dbdb6806416eb1771e853858591359fd70bade8a2a9cc7ff152b72390000000002faf08000010100000001a001',
    )
  })

  it('gathers no witness paths from a sub-transaction body', () => {
    const request = parsedSubTransactionWithKeyPathsSignTxRequest
    expect(request.tx.subTransactions[0].body.certificates).to.have.length(3)
    // only the transaction body input and certificate paths
    expect(gatherWitnessPaths(request)).to.deep.equal([
      request.tx.inputs[0].path,
      str_to_path("1852'/1815'/0'/2/0"),
    ])
    expect(gatherWitnessPaths(request)).to.deep.equal(
      subTransactionAndGuardsExpectedWitnessPaths,
    )
  })

  it('builds the sub-transaction and guards init APDU', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedSubTransactionAndGuardsSignTxRequest,
        subTransactionAndGuardsExpectedWitnessPaths,
        v9AppVersion,
      ),
    ).to.equal(subTransactionAndGuardsExpectedInitApduHex)
  })

  it('builds the sub-transaction body init APDU and raw tx', () => {
    const request = parseSignSubTransactionRequest({
      tx: {
        network: {networkId: 0, protocolMagic: 1},
        inputs: [inputs.utxoShelleyTestnet],
        outputs: [outputs.externalShelleyEnterpriseTestnet],
        ttl: 1000,
        certificates: [
          {
            type: CertificateType.STAKE_REGISTRATION_CONWAY,
            params: {
              stakeCredential: {
                type: CredentialParamsType.KEY_PATH,
                keyPath: str_to_path("1852'/1815'/0'/2/0"),
              },
              deposit: '2000000',
            },
          },
        ],
        withdrawals: [
          {
            stakeCredential: {
              type: CredentialParamsType.KEY_PATH,
              keyPath: str_to_path("1852'/1815'/0'/2/0"),
            },
            amount: 1000,
          },
        ],
        auxiliaryData: {
          type: TxAuxiliaryDataType.ARBITRARY_HASH,
          params: {
            hashHex:
              '008fc49abb82209dd83552da904ec65de06f43e63f01698c1122f76c6118af2a',
          },
        },
        validityIntervalStart: 100,
        mint: [
          {
            policyIdHex:
              '64640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c',
            tokens: [{assetNameHex: '746f6b656e', amount: 5}],
          },
        ],
        treasury: 27,
        donation: 28,
        requiredTopLevelGuards: [
          {
            credential: {
              type: CredentialParamsType.KEY_HASH,
              keyHashHex:
                '14c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f1124',
            },
          },
          {
            credential: {
              type: CredentialParamsType.KEY_PATH,
              keyPath: str_to_path("1852'/1815'/0'/2/0"),
            },
          },
          {
            credential: {
              type: CredentialParamsType.SCRIPT_HASH,
              scriptHashHex:
                '64640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c',
            },
            datumHex:
              'd87986182a26c2490100000000000000005f5840abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab46ababababababff820102a1410103',
          },
        ],
      },
      signingMode: TransactionSigningMode.ORDINARY_TRANSACTION,
      options: {tagCborSets: true},
    })

    // from the app CommandBuilder (tests/application_client/command_builder.py) for case Sign_sub_tx_ordinary_all_fields
    expect(
      serializeTransactionRaw(v9AppVersion, request.tx).toString('hex'),
    ).to.equal(
      'b84a0f15c218b0ec4cbdc0537a85d121620f1fd5a1ab69ad8cf80b6a2f54ac2500000000002d01001d60b8d52f1454659780800370a190884c38b8583c46a92d8b0f9857bd100000000005f5e100000101000000000000000003e80702058000073c8000071780000000000000020000000000000000001e848000000000000003e802058000073c80000717800000000000000200000000000000000000006464640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c000105746f6b656e0000000000000005000000000000001b000000000000001c0014c16d7f43243bd81478e68b9db53a8528fd4fb1078d58d54a7f11240102058000073c80000717800000000000000200000000010164640ec9c01e445fb8ba49897c42bdd7e86729f1bf2551e42765e73c020063d87986182a26c2490100000000000000005f5840abababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababababab46ababababababff820102a1410103',
    )
    expect(
      serializeApdu(
        buildSignTxInit(v9AppVersion, request, gatherWitnessPaths(request)),
      ).toString('hex'),
    ).to.equal(
      'd72110005a0000000000000001000000000103010001000102000100010200008fc49abb82209dd83552da904ec65de06f43e63f01698c1122f76c6118af2a0200010100000000000101010000000002020000000300000000000000020194',
    )
  })

  it('builds the Babbage ordinary init APDU with empty sub-transaction and guard counts', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedBabbageOrdinarySignTxRequest,
        babbageOrdinaryExpectedWitnessPaths,
        v9AppVersion,
      ),
    ).to.equal(babbageOrdinaryExpectedInitApduWithEmptyCountsHex)
  })

  it('builds the CIP36 vote-key-hex APDUs like the Python fixture', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedCIP36VoteKeyHexSignTxRequest,
        cip36VoteKeyHexExpectedWitnessPaths,
      ),
    ).to.equal(cip36VoteKeyHexExpectedInitApduHex)
    expect(
      serializeBuiltAuxInitApduHex(parsedCIP36VoteKeyHexSignTxRequest),
    ).to.equal(cip36VoteKeyHexExpectedAuxInitApduHex)
    expect(
      serializeBuiltChunkApdusHex(parsedCIP36VoteKeyHexSignTxRequest),
    ).to.deep.equal(cip36VoteKeyHexExpectedChunkApdusHex)
    expect(
      serializeBuiltWitnessApdusHex(cip36VoteKeyHexExpectedWitnessPaths),
    ).to.deep.equal(cip36VoteKeyHexExpectedWitnessApdusHex)
  })

  it('builds the CIP36 delegation APDUs like the Python fixture', () => {
    expect(
      serializeBuiltInitApduHex(
        parsedCIP36DelegationsSignTxRequest,
        cip36DelegationsExpectedWitnessPaths,
      ),
    ).to.equal(cip36DelegationsExpectedInitApduHex)
    expect(
      serializeBuiltAuxInitApduHex(parsedCIP36DelegationsSignTxRequest),
    ).to.equal(cip36DelegationsExpectedAuxInitApduHex)
    expect(
      serializeBuiltAuxDelegationApdusHex(parsedCIP36DelegationsSignTxRequest),
    ).to.deep.equal(cip36DelegationsExpectedAuxDelegationApdusHex)
    expect(
      serializeBuiltChunkApdusHex(parsedCIP36DelegationsSignTxRequest),
    ).to.deep.equal(cip36DelegationsExpectedChunkApdusHex)
    expect(
      serializeBuiltWitnessApdusHex(cip36DelegationsExpectedWitnessPaths),
    ).to.deep.equal(cip36DelegationsExpectedWitnessApdusHex)
  })

  it('yields the Alonzo trezor-parity sender sequence', () => {
    const expected = [
      alonzoExpectedInitApduHex,
      ...alonzoExpectedChunkApdusHex,
      ...alonzoExpectedWitnessApdusHex,
    ]
    const responses = [
      ...expected.slice(0, -3).map(() => Buffer.alloc(0)),
      Buffer.alloc(32, 0xaa),
      Buffer.alloc(64, 0xbb),
      Buffer.alloc(64, 0xbb),
    ]
    const {yieldedHex, result} = exhaustSender(
      parsedAlonzoTrezorSignTxRequest,
      alonzoExpectedWitnessPaths,
      responses,
    )

    expect(yieldedHex).to.deep.equal(expected)
    expect(result.txHashResponse.equals(Buffer.alloc(32, 0xaa))).to.equal(true)
    expect(result.witnessResponses).to.have.length(2)
  })

  it('yields the CIP36 vote-key-hex sender sequence and captures aux data response', () => {
    const expected = [
      cip36VoteKeyHexExpectedInitApduHex,
      cip36VoteKeyHexExpectedAuxInitApduHex,
      ...cip36VoteKeyHexExpectedChunkApdusHex,
      ...cip36VoteKeyHexExpectedWitnessApdusHex,
    ]
    const responses = [
      Buffer.alloc(0),
      Buffer.from(cip36VoteKeyHexAuxDataResponseHex, 'hex'),
      Buffer.alloc(32, 0xaa),
      Buffer.alloc(64, 0xbb),
    ]
    const {yieldedHex, result} = exhaustSender(
      parsedCIP36VoteKeyHexSignTxRequest,
      cip36VoteKeyHexExpectedWitnessPaths,
      responses,
    )

    expect(yieldedHex).to.deep.equal(expected)
    expect(result.auxiliaryDataResponse?.toString('hex')).to.equal(
      cip36VoteKeyHexAuxDataResponseHex,
    )
  })

  it('yields the CIP36 delegations sender sequence and captures final delegation response', () => {
    const expected = [
      cip36DelegationsExpectedInitApduHex,
      cip36DelegationsExpectedAuxInitApduHex,
      ...cip36DelegationsExpectedAuxDelegationApdusHex,
      ...cip36DelegationsExpectedChunkApdusHex,
      ...cip36DelegationsExpectedWitnessApdusHex,
    ]
    const responses = [
      Buffer.alloc(0),
      Buffer.alloc(0),
      Buffer.alloc(0),
      Buffer.from(cip36DelegationsAuxDataResponseHex, 'hex'),
      Buffer.alloc(32, 0xaa),
      Buffer.alloc(64, 0xbb),
    ]
    const {yieldedHex, result} = exhaustSender(
      parsedCIP36DelegationsSignTxRequest,
      cip36DelegationsExpectedWitnessPaths,
      responses,
    )

    expect(yieldedHex).to.deep.equal(expected)
    expect(result.auxiliaryDataResponse?.toString('hex')).to.equal(
      cip36DelegationsAuxDataResponseHex,
    )
  })

  it('returns the CIP36 auxiliaryDataSupplement in the v8 signTransaction result', () => {
    const result = exhaustSignTransaction(parsedCIP36DelegationsSignTxRequest, [
      Buffer.alloc(0),
      Buffer.alloc(0),
      Buffer.alloc(0),
      Buffer.from(cip36DelegationsAuxDataResponseHex, 'hex'),
      Buffer.alloc(32, 0xaa),
      Buffer.alloc(64, 0xbb),
    ])

    expect(result.auxiliaryDataSupplement).to.deep.equal(
      testsCVoteRegistrationCIP36[5].expectedResult.auxiliaryDataSupplement,
    )
  })
})
