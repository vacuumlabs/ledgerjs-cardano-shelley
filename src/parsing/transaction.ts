import {InvalidData} from '../errors'
import {InvalidDataReason} from '../errors/invalidDataReason'
import type {
  HexString,
  ParsedNetwork,
  Uint64_str,
  ParsedSigningRequest,
  ParsedTransaction,
  ParsedTransactionOptions,
  ParsedCertificate,
  ParsedInput,
  ParsedRequiredSigner,
  ParsedRequiredTopLevelGuard,
  ParsedVote,
  ParsedVoter,
  ParsedVoterVotes,
  ParsedWithdrawal,
  ParsedDirectDeposit,
  ParsedAccountBalanceInterval,
  ValidBIP32Path,
} from '../types/internal'
import {
  SCRIPT_HASH_LENGTH,
  AccountBalanceIntervalType,
  CertificateType,
  KEY_HASH_LENGTH,
  RequiredSignerType,
  SCRIPT_DATA_HASH_LENGTH,
  CredentialType,
  TX_HASH_LENGTH,
  TxBodyKind,
} from '../types/internal'
import type {
  SignSubTransactionRequest,
  SignTransactionRequest,
  Transaction,
  TransactionOptions,
  Certificate,
  RequiredSigner,
  NestedSubTransaction,
  RequiredTopLevelGuard,
  SubTransaction,
  TxInput,
  Vote,
  Voter,
  VoterVotes,
  Withdrawal,
  DirectDeposit,
  AccountBalanceInterval,
  bigint_like,
} from '../types/public'
import {
  HARDENED,
  VoterType,
  PoolKeyType,
  PoolOwnerType,
  RequiredSignersFormat,
  TransactionSigningMode,
  TxOutputDestinationType,
  TxAuxiliaryDataType,
  TxRequiredSignerType,
  VoteOption,
} from '../types/public'
import {unreachable} from '../utils/assert'
import {
  isArray,
  isObject,
  parseBIP32Path,
  parseHexString,
  parseHexStringOfLength,
  parseInt64_str,
  parseBoolean,
  parseCredential,
  parseUint32_t,
  parseUint64_str,
  validate,
  parseAnchor,
  parseCoin,
} from '../utils/parse'
import {parseCertificate} from './certificate'
import {MAX_LOVELACE_SUPPLY_STR, UINT16_MAX} from './constants'
import {parseNetwork} from './network'
import {parseTokenBundle, parseTxOutput} from './output'
import {parseTxAuxiliaryData} from './txAuxiliaryData'

// Fails to compile if a Transaction or SubTransaction field has no
// ParsedTransaction counterpart (or the reverse).
type EqualTxKeys = keyof (Transaction &
  SubTransaction) extends keyof ParsedTransaction
  ? keyof ParsedTransaction extends keyof (Transaction & SubTransaction)
    ? true
    : false
  : false
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- compile-time check only
const _sameTxKeys: EqualTxKeys = true

function parseTxInput(input: TxInput): ParsedInput {
  validate(isObject(input), InvalidDataReason.INPUT_INVALID_TX_HASH)
  const txHashHex = parseHexStringOfLength(
    input.txHashHex,
    TX_HASH_LENGTH,
    InvalidDataReason.INPUT_INVALID_TX_HASH,
  )
  const outputIndex = parseUint32_t(
    input.outputIndex,
    InvalidDataReason.INPUT_INVALID_UTXO_INDEX,
  )
  return {
    txHashHex,
    outputIndex,
    path:
      input.path != null
        ? parseBIP32Path(input.path, InvalidDataReason.INPUT_INVALID_PATH)
        : null,
  }
}

function parseWithdrawal(params: Withdrawal): ParsedWithdrawal {
  validate(isObject(params), InvalidDataReason.WITHDRAWAL_INVALID_AMOUNT)
  return {
    amount: parseCoin(
      params.amount,
      InvalidDataReason.WITHDRAWAL_INVALID_AMOUNT,
    ),
    stakeCredential: parseCredential(
      params.stakeCredential,
      InvalidDataReason.WITHDRAWAL_INVALID_STAKE_CREDENTIAL,
    ),
  }
}

function parseRequiredSigner(
  requiredSigner: RequiredSigner,
): ParsedRequiredSigner {
  validate(
    isObject(requiredSigner),
    InvalidDataReason.UNKNOWN_REQUIRED_SIGNER_TYPE,
  )
  switch (requiredSigner.type) {
    case TxRequiredSignerType.PATH:
      return {
        type: RequiredSignerType.PATH,
        path: parseBIP32Path(
          requiredSigner.path,
          InvalidDataReason.REQUIRED_SIGNER_INVALID_PATH,
        ),
      }
    case TxRequiredSignerType.HASH:
      return {
        type: RequiredSignerType.HASH,
        hashHex: parseHexStringOfLength(
          requiredSigner.hashHex,
          KEY_HASH_LENGTH,
          InvalidDataReason.VKEY_HASH_WRONG_LENGTH,
        ),
      }
    case TxRequiredSignerType.SCRIPT_HASH:
      return {
        type: RequiredSignerType.SCRIPT_HASH,
        hashHex: parseHexStringOfLength(
          requiredSigner.hashHex,
          SCRIPT_HASH_LENGTH,
          InvalidDataReason.REQUIRED_SIGNER_INVALID_SCRIPT_HASH,
        ),
      }
    default:
      throw new InvalidData(InvalidDataReason.UNKNOWN_REQUIRED_SIGNER_TYPE)
  }
}

function parseVoter(voter: Voter): ParsedVoter {
  const errMsg = InvalidDataReason.VOTER_INVALID
  validate(isObject(voter), errMsg)
  switch (voter.type) {
    case VoterType.COMMITTEE_KEY_HASH:
    case VoterType.DREP_KEY_HASH:
    case VoterType.STAKE_POOL_KEY_HASH:
      return {
        type: voter.type,
        keyHashHex: parseHexStringOfLength(
          voter.keyHashHex,
          KEY_HASH_LENGTH,
          errMsg,
        ),
      }
    case VoterType.COMMITTEE_KEY_PATH:
    case VoterType.DREP_KEY_PATH:
    case VoterType.STAKE_POOL_KEY_PATH:
      return {
        type: voter.type,
        keyPath: parseBIP32Path(voter.keyPath, errMsg),
      }

    case VoterType.DREP_SCRIPT_HASH:
    case VoterType.COMMITTEE_SCRIPT_HASH:
      return {
        type: voter.type,
        scriptHashHex: parseHexStringOfLength(
          voter.scriptHashHex,
          SCRIPT_HASH_LENGTH,
          errMsg,
        ),
      }

    default:
      unreachable(voter)
  }
}

function parseVoteOption(voteOption: VoteOption): VoteOption {
  switch (voteOption) {
    case VoteOption.NO:
    case VoteOption.YES:
    case VoteOption.ABSTAIN:
      return voteOption
    default:
      throw new InvalidData(
        InvalidDataReason.VOTING_PROCEDURE_INVALID_VOTE_OPTION,
      )
  }
}

function parseVote(vote: Vote): ParsedVote {
  validate(isObject(vote), InvalidDataReason.GOV_ACTION_ID_INVALID)
  validate(isObject(vote.govActionId), InvalidDataReason.GOV_ACTION_ID_INVALID)
  validate(
    isObject(vote.votingProcedure),
    InvalidDataReason.VOTING_PROCEDURE_INVALID,
  )
  return {
    govActionId: {
      txHashHex: parseHexStringOfLength(
        vote.govActionId.txHashHex,
        TX_HASH_LENGTH,
        InvalidDataReason.GOV_ACTION_ID_INVALID_TX_HASH,
      ),
      govActionIndex: parseUint32_t(
        vote.govActionId.govActionIndex,
        InvalidDataReason.GOV_ACTION_ID_INVALID_INDEX,
      ),
    },
    votingProcedure: {
      vote: parseVoteOption(vote.votingProcedure.vote),
      anchor:
        vote.votingProcedure.anchor == null
          ? null
          : parseAnchor(vote.votingProcedure.anchor),
    },
  }
}

function parseVoterVotes(voterVotes: VoterVotes): ParsedVoterVotes {
  validate(isObject(voterVotes), InvalidDataReason.VOTER_VOTES_NOT_ARRAY)
  validate(isArray(voterVotes.votes), InvalidDataReason.VOTER_VOTES_NOT_ARRAY)
  return {
    voter: parseVoter(voterVotes.voter),
    votes: voterVotes.votes.map((v) => parseVote(v)),
  }
}

function parseCertificates(
  certificates: Array<Certificate>,
): Array<ParsedCertificate> {
  validate(isArray(certificates), InvalidDataReason.CERTIFICATES_NOT_ARRAY)

  const parsed = certificates.map((cert) => parseCertificate(cert))

  return parsed
}

function parseWithdrawals(
  withdrawals: Array<Withdrawal>,
): Array<ParsedWithdrawal> {
  validate(isArray(withdrawals), InvalidDataReason.WITHDRAWALS_NOT_ARRAY)
  return withdrawals.map((withdrawal) => parseWithdrawal(withdrawal))
}

function parseCollateralInputs(inputs: Array<TxInput>): Array<ParsedInput> {
  validate(isArray(inputs), InvalidDataReason.COLLATERAL_INPUTS_NOT_ARRAY)
  return inputs.map((input) => parseTxInput(input))
}

function parseRequiredSigners(
  requiredSigners: Array<RequiredSigner>,
): Array<ParsedRequiredSigner> {
  validate(
    isArray(requiredSigners),
    InvalidDataReason.REQUIRED_SIGNERS_NOT_ARRAY,
  )
  return requiredSigners.map((requiredSigner) =>
    parseRequiredSigner(requiredSigner),
  )
}

// The device reads a CBOR blob with a 16-bit length, and the length must not be 0
function parseCborBlobHex(
  value: unknown,
  errMsg: InvalidDataReason,
): HexString {
  const hex = parseHexString(value, errMsg)
  validate(hex.length > 0 && hex.length / 2 <= UINT16_MAX, errMsg)
  return hex
}

function parseRequiredTopLevelGuard(
  guard: RequiredTopLevelGuard,
): ParsedRequiredTopLevelGuard {
  validate(isObject(guard), InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID)
  const {credential, datumHex: guardDatumHex, ...rest} = guard
  // Reject an unknown field with a value, so that the device does not sign a
  // guard without it.
  const unknownFields: Record<string, never> = rest
  validate(
    Object.values(unknownFields).every((value) => value == null),
    InvalidDataReason.TX_UNKNOWN_FIELD,
  )
  const datumHex =
    guardDatumHex == null
      ? null
      : parseCborBlobHex(
          guardDatumHex,
          InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID_DATUM,
        )
  return {
    credential: parseCredential(
      credential,
      InvalidDataReason.REQUIRED_TOP_LEVEL_GUARD_INVALID_CREDENTIAL,
    ),
    datumHex,
  }
}

function parseRequiredTopLevelGuards(
  guards: Array<RequiredTopLevelGuard>,
): ParsedRequiredTopLevelGuard[] {
  validate(
    isArray(guards),
    InvalidDataReason.REQUIRED_TOP_LEVEL_GUARDS_NOT_ARRAY,
  )
  return guards.map((guard) => parseRequiredTopLevelGuard(guard))
}

// The parts of a sub-transaction except the body, which parseTransactionBody reads
function parseNestedSubTransactionParts(
  subTransaction: NestedSubTransaction,
  topLevelTagCborSets: boolean,
): {
  txBody: SubTransaction
  tagCborSets: boolean
  witnessSetHex: HexString
  auxiliaryDataHex: HexString | null
} {
  validate(isObject(subTransaction), InvalidDataReason.SUB_TRANSACTION_INVALID)
  const {
    body: txBody,
    tagCborSets: txTagCborSets,
    witnessSetHex: txWitnessSetHex,
    auxiliaryDataHex: txAuxiliaryDataHex,
    ...rest
  } = subTransaction
  // Reject an unknown field with a value, so that the device does not sign a
  // body without it. Runtime values can have fields the type does not allow.
  const unknownFields: Record<string, never> = rest
  validate(
    Object.values(unknownFields).every((value) => value == null),
    InvalidDataReason.TX_UNKNOWN_FIELD,
  )
  validate(isObject(txBody), InvalidDataReason.SUB_TRANSACTION_INVALID)

  return {
    txBody,
    tagCborSets:
      txTagCborSets == null
        ? topLevelTagCborSets
        : parseBoolean(
            txTagCborSets,
            InvalidDataReason.SUB_TRANSACTION_INVALID_TAG_CBOR_SETS,
          ),
    witnessSetHex: parseCborBlobHex(
      txWitnessSetHex,
      InvalidDataReason.SUB_TRANSACTION_INVALID_WITNESS_SET,
    ),
    auxiliaryDataHex:
      txAuxiliaryDataHex == null
        ? null
        : parseCborBlobHex(
            txAuxiliaryDataHex,
            InvalidDataReason.SUB_TRANSACTION_INVALID_AUXILIARY_DATA,
          ),
  }
}

// The rules for a sub-transaction body in a transaction body
function validateNestedSubTransactionBody(
  body: ParsedTransaction,
  network: ParsedNetwork,
): void {
  // the device takes the network of a sub-transaction from the transaction
  validate(
    body.network.networkId === network.networkId &&
      body.network.protocolMagic === network.protocolMagic,
    InvalidDataReason.SUB_TRANSACTION_NETWORK_MISMATCH,
  )
  // the device has no APDU exchange for CIP-36 registration data in a sub-transaction
  validate(
    body.auxiliaryData?.type !== TxAuxiliaryDataType.CIP36_REGISTRATION,
    InvalidDataReason.SUB_TRANSACTION_CIP36_REGISTRATION_NOT_ALLOWED,
  )

  // The device does not sign a sub-transaction body in a transaction body, so
  // the signing mode rules do not apply to it. It has no pool registration and
  // no paths in inputs, stake pool voters and pool retirement (see "Nested
  // sub-transaction policy" in doc/tx.md of the Ledger app). The device shows
  // the other paths, but it does not witness them.
  validate(
    body.certificates.every(
      (certificate) =>
        certificate.type !== CertificateType.STAKE_POOL_REGISTRATION,
    ),
    InvalidDataReason.SUB_TRANSACTION_POOL_REGISTRATION_NOT_ALLOWED,
  )
  // The device does not get input paths (an input is only a hash and an
  // index), and the witnesses are gathered only from the transaction body,
  // so the path would be dropped without a witness for it.
  validate(
    body.inputs.every((input) => input.path == null),
    InvalidDataReason.SUB_TRANSACTION_INPUT_PATH_NOT_ALLOWED,
  )
  // the pool key is a path or a key hash; only the key hash is allowed
  validate(
    body.certificates.every(
      (certificate) =>
        certificate.type !== CertificateType.STAKE_POOL_RETIREMENT ||
        certificate.poolCredential.type !== PoolKeyType.DEVICE_OWNED,
    ),
    InvalidDataReason.SUB_TRANSACTION_POOL_RETIREMENT_POOL_KEY_PATH_NOT_ALLOWED,
  )
  validate(
    body.votingProcedures.every(
      (voterVotes) => voterVotes.voter.type !== VoterType.STAKE_POOL_KEY_PATH,
    ),
    InvalidDataReason.SUB_TRANSACTION_STAKE_POOL_VOTER_PATH_NOT_ALLOWED,
  )
  // Own outputs are allowed in all signing modes. parseTxOutput already
  // rejects an own output with a script payment part.
}

function parseReferenceInputs(inputs: Array<TxInput>): Array<ParsedInput> {
  validate(isArray(inputs), InvalidDataReason.REFERENCE_INPUTS_NOT_ARRAY)
  return inputs.map((input) => parseTxInput(input))
}

function parseVotingProcedures(
  votingProcedures: Array<VoterVotes>,
): Array<ParsedVoterVotes> {
  validate(
    isArray(votingProcedures),
    InvalidDataReason.VOTING_PROCEDURES_NOT_ARRAY,
  )
  return votingProcedures.map((voterVotes) => parseVoterVotes(voterVotes))
}

function parseDirectDeposit(deposit: DirectDeposit): ParsedDirectDeposit {
  validate(isObject(deposit), InvalidDataReason.DIRECT_DEPOSIT_INVALID)
  const {stakeCredential, amount, ...rest} = deposit
  // Reject an unknown field with a value, so that the device does not sign a
  // deposit without it.
  const unknownFields: Record<string, never> = rest
  validate(
    Object.values(unknownFields).every((value) => value == null),
    InvalidDataReason.TX_UNKNOWN_FIELD,
  )
  return {
    amount: parseCoin(amount, InvalidDataReason.DIRECT_DEPOSIT_INVALID_AMOUNT),
    stakeCredential: parseCredential(
      stakeCredential,
      InvalidDataReason.DIRECT_DEPOSIT_INVALID_STAKE_CREDENTIAL,
    ),
  }
}

function parseDirectDeposits(
  deposits: Array<DirectDeposit>,
): ParsedDirectDeposit[] {
  validate(isArray(deposits), InvalidDataReason.DIRECT_DEPOSITS_NOT_ARRAY)
  return deposits.map((deposit) => parseDirectDeposit(deposit))
}

function parseAccountBalanceInterval(
  interval: AccountBalanceInterval,
): ParsedAccountBalanceInterval {
  validate(
    isObject(interval),
    InvalidDataReason.ACCOUNT_BALANCE_INTERVAL_INVALID,
  )
  const {stakeCredential: intervalStakeCredential, ...typeAndBalances} =
    interval
  // Reject an unknown field with a value (e.g. a bound that the type does not
  // have), so that the device does not sign an interval without it.
  const validateNoUnknownFields = (unknownFields: Record<string, never>) =>
    validate(
      Object.values(unknownFields).every((value) => value == null),
      InvalidDataReason.TX_UNKNOWN_FIELD,
    )
  const parseBalance = (balance: bigint_like) =>
    parseCoin(
      balance,
      InvalidDataReason.ACCOUNT_BALANCE_INTERVAL_INVALID_BALANCE,
    )
  const stakeCredential = parseCredential(
    intervalStakeCredential,
    InvalidDataReason.ACCOUNT_BALANCE_INTERVAL_INVALID_STAKE_CREDENTIAL,
  )

  switch (typeAndBalances.type) {
    case AccountBalanceIntervalType.EXACT: {
      const {type, balance, ...rest} = typeAndBalances
      validateNoUnknownFields(rest)
      return {stakeCredential, type, balance: parseBalance(balance)}
    }
    case AccountBalanceIntervalType.LOWER_BOUND: {
      const {type, lowerBound, ...rest} = typeAndBalances
      validateNoUnknownFields(rest)
      return {stakeCredential, type, lowerBound: parseBalance(lowerBound)}
    }
    case AccountBalanceIntervalType.UPPER_BOUND: {
      const {type, upperBound, ...rest} = typeAndBalances
      validateNoUnknownFields(rest)
      return {stakeCredential, type, upperBound: parseBalance(upperBound)}
    }
    case AccountBalanceIntervalType.BOTH_BOUNDS: {
      const {type, lowerBound, upperBound, ...rest} = typeAndBalances
      validateNoUnknownFields(rest)
      return {
        stakeCredential,
        type,
        lowerBound: parseBalance(lowerBound),
        upperBound: parseBalance(upperBound),
      }
    }
    default:
      throw new InvalidData(
        InvalidDataReason.ACCOUNT_BALANCE_INTERVAL_INVALID_TYPE,
      )
  }
}

function parseAccountBalanceIntervals(
  intervals: Array<AccountBalanceInterval>,
): ParsedAccountBalanceInterval[] {
  validate(
    isArray(intervals),
    InvalidDataReason.ACCOUNT_BALANCE_INTERVALS_NOT_ARRAY,
  )
  return intervals.map((interval) => parseAccountBalanceInterval(interval))
}

function parseAdditionalWitnessPaths(
  additionalWitnessPaths: Array<number[]>,
): Array<ValidBIP32Path> {
  validate(
    isArray(additionalWitnessPaths),
    InvalidDataReason.ADDITIONAL_WITNESSES_NOT_ARRAY,
  )
  return additionalWitnessPaths.map((path) =>
    parseBIP32Path(path, InvalidDataReason.INVALID_PATH),
  )
}

export function parseSigningMode(
  mode: TransactionSigningMode,
): TransactionSigningMode {
  switch (mode) {
    case TransactionSigningMode.ORDINARY_TRANSACTION:
    case TransactionSigningMode.POOL_REGISTRATION_AS_OWNER:
    case TransactionSigningMode.POOL_REGISTRATION_AS_OPERATOR:
    case TransactionSigningMode.MULTISIG_TRANSACTION:
    case TransactionSigningMode.PLUTUS_TRANSACTION:
    case TransactionSigningMode.UNRESTRICTED_TRANSACTION:
    case TransactionSigningMode.POOL_REGISTRATION_AS_PAYER:
    case TransactionSigningMode.POOL_RETIREMENT_AS_PAYER:
      return mode
    default:
      throw new InvalidData(InvalidDataReason.SIGN_MODE_UNKNOWN)
  }
}

function hasPlutusFields(tx: ParsedTransaction): boolean {
  // These fields are Plutus-only in the current device policy, so any one of
  // them is enough to resolve AUTO to PLUTUS immediately.
  return (
    tx.scriptDataHashHex != null ||
    tx.collateralInputs.length > 0 ||
    tx.collateralOutput != null ||
    tx.totalCollateral != null ||
    tx.referenceInputs.length > 0
  )
}

function inferPoolRegistrationSigningMode(
  tx: ParsedTransaction,
): TransactionSigningMode | null {
  // Pool registration owner/operator modes are only possible when a pool
  // registration certificate is present. Otherwise this helper has no signal.
  const poolRegistrationCertificates = tx.certificates.filter(
    (certificate) =>
      certificate.type === CertificateType.STAKE_POOL_REGISTRATION,
  )

  if (poolRegistrationCertificates.length === 0) {
    return null
  }

  if (tx.certificates.length !== 1) {
    // Pool owner/operator modes are only uniquely identifiable when the
    // transaction has exactly one certificate and that certificate is the pool
    // registration itself. Once other certificates are present, AUTO cannot
    // tell whether pool-specific signing should still apply or whether the
    // transaction belongs to a different mode entirely.
    throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
  }

  // there is only one certificate, and it is pool registration
  const certificate = poolRegistrationCertificates[0]
  // In the parsed JS model, DEVICE_OWNED owner corresponds to a path owner on
  // the device side, while THIRD_PARTY corresponds to a hash owner.
  const deviceOwnedOwnerCount = certificate.pool.owners.filter(
    (owner) => owner.type === PoolOwnerType.DEVICE_OWNED,
  ).length

  // Owner mode is the unique shape "third-party pool key + exactly one
  // device-owned owner".
  if (
    certificate.pool.poolKey.type === PoolKeyType.THIRD_PARTY &&
    deviceOwnedOwnerCount === 1
  ) {
    return TransactionSigningMode.POOL_REGISTRATION_AS_OWNER
  }

  // Operator mode is the unique shape "device-owned pool key + no
  // device-owned owners".
  if (
    certificate.pool.poolKey.type === PoolKeyType.DEVICE_OWNED &&
    deviceOwnedOwnerCount === 0
  ) {
    return TransactionSigningMode.POOL_REGISTRATION_AS_OPERATOR
  }

  // Payer mode is the unique shape "third-party pool key + no device-owned
  // owners" -- the payer holds neither the pool's own credential nor any
  // owner's.
  if (
    certificate.pool.poolKey.type === PoolKeyType.THIRD_PARTY &&
    deviceOwnedOwnerCount === 0
  ) {
    return TransactionSigningMode.POOL_REGISTRATION_AS_PAYER
  }

  // Any other pool-registration shape is not unique enough for AUTO to choose
  // between owner, operator and payer modes.
  throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
}

function inferPoolRetirementSigningMode(
  tx: ParsedTransaction,
): TransactionSigningMode | null {
  const retirementCertificates = tx.certificates.filter(
    (certificate) => certificate.type === CertificateType.STAKE_POOL_RETIREMENT,
  )

  if (retirementCertificates.length === 0) {
    return null
  }

  const hashPoolKeyCount = retirementCertificates.filter(
    (certificate) =>
      certificate.poolCredential.type === PoolKeyType.THIRD_PARTY,
  ).length

  if (hashPoolKeyCount === 0) {
    return null
  }

  // A hash-form pool key is only signable in payer mode, which requires all of
  // them to be hashes.
  if (hashPoolKeyCount !== retirementCertificates.length) {
    throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
  }

  // Payer mode allows several retirement certificates, but no other kinds.
  if (tx.certificates.length !== retirementCertificates.length) {
    throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
  }

  return TransactionSigningMode.POOL_RETIREMENT_AS_PAYER
}

function inferOrdinaryOrMultisigFromTx(
  tx: ParsedTransaction,
):
  | TransactionSigningMode.ORDINARY_TRANSACTION
  | TransactionSigningMode.MULTISIG_TRANSACTION
  | null {
  let mode:
    | TransactionSigningMode.ORDINARY_TRANSACTION
    | TransactionSigningMode.MULTISIG_TRANSACTION
    | null = null

  const commitMode = (
    newMode:
      | TransactionSigningMode.ORDINARY_TRANSACTION
      | TransactionSigningMode.MULTISIG_TRANSACTION,
  ) => {
    // The first ordinary/multisig signal commits the mode.
    if (mode == null) {
      mode = newMode
      return
    }

    // Repeating the same signal is consistent and changes nothing.
    if (mode === newMode) {
      return
    }

    // Unrestricted mode is explicitly requested by the user (requires expert
    // mode on device) and must never be auto-inferred.  Conflicting ordinary
    // vs. multisig signals are therefore still unrecoverable here.
    throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
  }

  const commitCredentialMode = (credentialType: CredentialType) => {
    // For AUTO purposes, KEY_PATH implies ordinary mode and SCRIPT_HASH implies
    // multisig mode. KEY_HASH is not a useful signal here.
    if (credentialType === CredentialType.KEY_PATH) {
      commitMode(TransactionSigningMode.ORDINARY_TRANSACTION)
      return
    }

    if (credentialType === CredentialType.SCRIPT_HASH) {
      commitMode(TransactionSigningMode.MULTISIG_TRANSACTION)
    }
  }

  // Witnessed inputs imply ordinary mode because multisig transactions do not
  // witness spent UTxOs via input.path.
  if (tx.inputs.some((input) => input.path != null)) {
    commitMode(TransactionSigningMode.ORDINARY_TRANSACTION)
  }

  // Device-owned outputs imply ordinary mode because multisig mode requires all
  // outputs to be third-party addresses.
  if (
    tx.outputs.some(
      (output) =>
        output.destination.type === TxOutputDestinationType.DEVICE_OWNED,
    )
  ) {
    commitMode(TransactionSigningMode.ORDINARY_TRANSACTION)
  }

  for (const certificate of tx.certificates) {
    switch (certificate.type) {
      case CertificateType.STAKE_REGISTRATION:
      case CertificateType.STAKE_REGISTRATION_CONWAY:
      case CertificateType.STAKE_DEREGISTRATION:
      case CertificateType.STAKE_DEREGISTRATION_CONWAY:
      case CertificateType.STAKE_DELEGATION:
      case CertificateType.VOTE_DELEGATION:
      case CertificateType.STAKE_POOL_AND_DREP_DELEGATION:
      case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_STAKE_POOL:
      case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_DREP:
      case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_STAKE_POOL_AND_DREP:
        // Staking-style credentials are direct ordinary-vs-multisig signals.
        commitCredentialMode(certificate.stakeCredential.type)
        break
      case CertificateType.AUTHORIZE_COMMITTEE_HOT:
      case CertificateType.RESIGN_COMMITTEE_COLD:
        commitCredentialMode(certificate.coldCredential.type)
        break
      case CertificateType.DREP_REGISTRATION:
      case CertificateType.DREP_DEREGISTRATION:
      case CertificateType.DREP_UPDATE:
        commitCredentialMode(certificate.dRepCredential.type)
        break
      case CertificateType.STAKE_POOL_RETIREMENT:
        // Pool retirement is not allowed in multisig mode, so its presence is
        // enough to commit to ordinary mode.
        commitMode(TransactionSigningMode.ORDINARY_TRANSACTION)
        break
      default:
        // Other certificate kinds do not help distinguish ordinary vs multisig.
        break
    }
  }

  // Withdrawals use the same credential distinction as certificates.
  for (const withdrawal of tx.withdrawals) {
    commitCredentialMode(withdrawal.stakeCredential.type)
  }

  for (const voterVotes of tx.votingProcedures) {
    switch (voterVotes.voter.type) {
      case VoterType.COMMITTEE_KEY_PATH:
      case VoterType.DREP_KEY_PATH:
      case VoterType.STAKE_POOL_KEY_PATH:
        // Path-based Conway voters belong to ordinary mode.
        commitMode(TransactionSigningMode.ORDINARY_TRANSACTION)
        break
      case VoterType.COMMITTEE_SCRIPT_HASH:
      case VoterType.DREP_SCRIPT_HASH:
        // Script-hash Conway voters belong to multisig mode.
        commitMode(TransactionSigningMode.MULTISIG_TRANSACTION)
        break
      default:
        // No other voter kind distinguishes ordinary from multisig here.
        break
    }
  }

  // Direct deposits and account balance intervals given by path are not allowed
  // in multisig mode. Hashes are no signal, because any mode can use a
  // third-party account there.
  if (
    [
      ...tx.directDeposits,
      ...tx.accountBalanceIntervals,
      ...tx.startingAccountBalanceIntervals,
    ].some(
      ({stakeCredential}) => stakeCredential.type === CredentialType.KEY_PATH,
    )
  ) {
    commitMode(TransactionSigningMode.ORDINARY_TRANSACTION)
  }

  return mode
}

function inferOrdinaryOrMultisigFromWitnessPaths(
  additionalWitnessPaths: ValidBIP32Path[],
):
  | TransactionSigningMode.ORDINARY_TRANSACTION
  | TransactionSigningMode.MULTISIG_TRANSACTION
  | null {
  let hasOrdinaryWitnessPath = false
  let hasMultisigWitnessPath = false

  for (const path of additionalWitnessPaths) {
    const purpose = path[0] - HARDENED

    // 1852' paths are ordinary payment/staking paths, 1854' paths are
    // multisig payment/staking paths. Other purposes, such as 1855' mint
    // witnesses, do not distinguish the signing mode and are ignored here.
    if (purpose === 1852) {
      hasOrdinaryWitnessPath = true
    } else if (purpose === 1854) {
      hasMultisigWitnessPath = true
    }
  }

  if (hasOrdinaryWitnessPath && hasMultisigWitnessPath) {
    // Unrestricted mode is explicitly requested by the user (requires expert
    // mode on device) and must never be auto-inferred.
    throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
  }

  if (hasOrdinaryWitnessPath) {
    return TransactionSigningMode.ORDINARY_TRANSACTION
  }

  if (hasMultisigWitnessPath) {
    return TransactionSigningMode.MULTISIG_TRANSACTION
  }

  return null
}

function inferSigningMode(
  tx: ParsedTransaction,
  additionalWitnessPaths: ValidBIP32Path[],
): TransactionSigningMode {
  // Pool registration must win before the generic modes because the dedicated
  // pool modes have stricter transaction-shape requirements than ordinary,
  // multisig, or Plutus.
  const poolRegistrationMode = inferPoolRegistrationSigningMode(tx)
  if (poolRegistrationMode != null) {
    return poolRegistrationMode
  }

  const poolRetirementMode = inferPoolRetirementSigningMode(tx)
  if (poolRetirementMode != null) {
    return poolRetirementMode
  }

  // Plutus signals are unambiguous and do not need witness-path inspection.
  // The signing mode applies only to the transaction body, so the
  // sub-transaction bodies in it are not signals.
  if (hasPlutusFields(tx)) {
    return TransactionSigningMode.PLUTUS_TRANSACTION
  }

  const txMode = inferOrdinaryOrMultisigFromTx(tx)
  const witnessMode = inferOrdinaryOrMultisigFromWitnessPaths(
    additionalWitnessPaths,
  )

  if (txMode != null && witnessMode != null && txMode !== witnessMode) {
    // Unrestricted mode is explicitly requested by the user (requires expert
    // mode on device) and must never be auto-inferred.  Body-derived and
    // witness-derived signals must agree on a unique ordinary-vs-multisig
    // interpretation.
    throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
  }

  // Witness paths are only a fallback for otherwise body-ambiguous ordinary vs
  // multisig transactions.
  const mode = txMode ?? witnessMode
  if (mode != null) {
    return mode
  }

  throw new InvalidData(InvalidDataReason.CANNOT_DETERMINE_TX_SIGNING_MODE)
}

// The fields that a sub-transaction body does not have are optional here,
// so that both public types fit; the body kind decides which are allowed.
type TransactionBody = SubTransaction &
  Partial<
    Pick<
      Transaction,
      | 'fee'
      | 'collateralInputs'
      | 'collateralOutput'
      | 'totalCollateral'
      | 'subTransactions'
      | 'startingAccountBalanceIntervals'
    >
  >

function parseTransactionBody(
  tx: TransactionBody,
  bodyKind: TxBodyKind,
  tagCborSets = false,
): ParsedTransaction {
  const {
    network: txNetwork,
    inputs: txInputs,
    outputs: txOutputs,
    fee: txFee,
    ttl: txTtl,
    certificates: txCertificates,
    withdrawals: txWithdrawals,
    auxiliaryData: txAuxiliaryData,
    validityIntervalStart: txValidityIntervalStart,
    mint: txMint,
    scriptDataHashHex: txScriptDataHashHex,
    collateralInputs: txCollateralInputs,
    requiredSigners: txRequiredSigners,
    requiredSignersFormat: txRequiredSignersFormat,
    includeNetworkId: txIncludeNetworkId,
    collateralOutput: txCollateralOutput,
    totalCollateral: txTotalCollateral,
    referenceInputs: txReferenceInputs,
    votingProcedures: txVotingProcedures,
    treasury: txTreasury,
    donation: txDonation,
    subTransactions: txSubTransactions,
    requiredTopLevelGuards: txRequiredTopLevelGuards,
    directDeposits: txDirectDeposits,
    accountBalanceIntervals: txAccountBalanceIntervals,
    startingAccountBalanceIntervals: txStartingAccountBalanceIntervals,
    ...rest
  } = tx
  // Reject an unknown field with a value, so that the device does not sign a
  // body without it. Runtime values can have fields the type does not allow.
  const unknownFields: Record<string, never> = rest
  validate(
    Object.values(unknownFields).every((value) => value == null),
    InvalidDataReason.TX_UNKNOWN_FIELD,
  )

  const network = parseNetwork(txNetwork)
  // inputs
  validate(isArray(txInputs), InvalidDataReason.INPUTS_NOT_ARRAY)
  validate(txInputs.length > 0, InvalidDataReason.INPUTS_EMPTY)
  const inputs = txInputs.map((inp) => parseTxInput(inp))

  // outputs
  validate(isArray(txOutputs), InvalidDataReason.OUTPUTS_NOT_ARRAY)
  const outputs = txOutputs.map((o) => parseTxOutput(o, txNetwork))

  // fee
  const isSubTransaction = bodyKind === TxBodyKind.SUB_TRANSACTION
  let fee: Uint64_str | null = null
  if (isSubTransaction) {
    validate(txFee == null, InvalidDataReason.SUB_TRANSACTION_FEE_NOT_ALLOWED)
  } else {
    validate(txFee != null, InvalidDataReason.FEE_INVALID)
    fee = parseCoin(txFee, InvalidDataReason.FEE_INVALID)
  }

  //  ttl
  const ttl =
    txTtl == null
      ? null
      : parseUint64_str(txTtl, {}, InvalidDataReason.TTL_INVALID)

  // certificates
  const certificates = parseCertificates(txCertificates ?? [])

  // withdrawals
  // we can't check here, but withdrawal map keys (derived from stake credentials) should be in CBOR canonical ordering
  const withdrawals = parseWithdrawals(txWithdrawals ?? [])

  // auxiliary data
  const auxiliaryData =
    txAuxiliaryData == null
      ? null
      : parseTxAuxiliaryData(network, txAuxiliaryData)

  // validity start
  const validityIntervalStart =
    txValidityIntervalStart == null
      ? null
      : parseUint64_str(
          txValidityIntervalStart,
          {},
          InvalidDataReason.VALIDITY_INTERVAL_START_INVALID,
        )

  // mint instructions
  const mint =
    txMint == null ? null : parseTokenBundle(txMint, false, parseInt64_str)

  // script data hash hex
  const scriptDataHashHex =
    txScriptDataHashHex == null
      ? null
      : parseHexStringOfLength(
          txScriptDataHashHex,
          SCRIPT_DATA_HASH_LENGTH,
          InvalidDataReason.SCRIPT_DATA_HASH_WRONG_LENGTH,
        )

  // collateral fields
  if (isSubTransaction) {
    validate(
      txCollateralInputs == null,
      InvalidDataReason.SUB_TRANSACTION_COLLATERAL_INPUTS_NOT_ALLOWED,
    )
    validate(
      txCollateralOutput == null,
      InvalidDataReason.SUB_TRANSACTION_COLLATERAL_OUTPUT_NOT_ALLOWED,
    )
    validate(
      txTotalCollateral == null,
      InvalidDataReason.SUB_TRANSACTION_TOTAL_COLLATERAL_NOT_ALLOWED,
    )
  }

  // collateral inputs
  const collateralInputs = parseCollateralInputs(txCollateralInputs ?? [])

  // required signers
  const requiredSigners = parseRequiredSigners(txRequiredSigners ?? [])

  // guards encoding
  validate(
    txRequiredSignersFormat == null ||
      txRequiredSignersFormat === RequiredSignersFormat.KEY_HASHES ||
      txRequiredSignersFormat === RequiredSignersFormat.CREDENTIALS,
    InvalidDataReason.REQUIRED_SIGNERS_FORMAT_INVALID,
  )
  const requiredSignersFormat =
    txRequiredSignersFormat === RequiredSignersFormat.CREDENTIALS
      ? RequiredSignersFormat.CREDENTIALS
      : RequiredSignersFormat.KEY_HASHES
  validate(
    requiredSignersFormat === RequiredSignersFormat.CREDENTIALS ||
      requiredSigners.every(
        (requiredSigner) =>
          requiredSigner.type !== RequiredSignerType.SCRIPT_HASH,
      ),
    InvalidDataReason.REQUIRED_SIGNERS_SCRIPT_HASH_WITHOUT_CREDENTIALS,
  )

  // include network ID
  const includeNetworkId =
    txIncludeNetworkId == null
      ? false
      : parseBoolean(
          txIncludeNetworkId,
          InvalidDataReason.NETWORK_ID_INCLUDE_INVALID,
        )

  // collateral output
  const collateralOutput =
    txCollateralOutput == null
      ? null
      : parseTxOutput(txCollateralOutput, txNetwork)
  validate(
    collateralOutput?.datum == null,
    InvalidDataReason.COLLATERAL_INPUT_CONTAINS_DATUM,
  )
  validate(
    collateralOutput?.referenceScriptHex == null,
    InvalidDataReason.COLLATERAL_INPUT_CONTAINS_REFERENCE_SCRIPT,
  )

  // total collateral
  const totalCollateral =
    txTotalCollateral == null
      ? null
      : parseCoin(
          txTotalCollateral,
          InvalidDataReason.TOTAL_COLLATERAL_NOT_VALID,
        )

  // reference inputs
  const referenceInputs = parseReferenceInputs(txReferenceInputs ?? [])

  // voting procedures
  const votingProcedures = parseVotingProcedures(txVotingProcedures ?? [])

  // treasury
  const treasury =
    txTreasury == null
      ? null
      : parseCoin(txTreasury, InvalidDataReason.TREASURY_NOT_VALID)

  // donation
  const donation =
    txDonation == null
      ? null
      : parseUint64_str(
          txDonation,
          {min: '1', max: MAX_LOVELACE_SUPPLY_STR},
          InvalidDataReason.DONATION_NOT_VALID,
        )

  // sub-transactions
  if (isSubTransaction) {
    validate(
      txSubTransactions == null,
      InvalidDataReason.SUB_TRANSACTION_SUB_TRANSACTIONS_NOT_ALLOWED,
    )
  }
  validate(
    isArray(txSubTransactions ?? []),
    InvalidDataReason.SUB_TRANSACTIONS_NOT_ARRAY,
  )
  const subTransactions = (txSubTransactions ?? []).map((subTransaction) => {
    const {txBody, ...blobs} = parseNestedSubTransactionParts(
      subTransaction,
      tagCborSets,
    )
    // a sub-transaction body has the transaction body fields, so this parser reads it
    const body = parseTransactionBody(txBody, TxBodyKind.SUB_TRANSACTION)
    validateNestedSubTransactionBody(body, network)
    return {body, ...blobs}
  })

  // required top-level guards
  // we can't check here, but guard map keys (credentials) should be in CBOR canonical ordering
  const requiredTopLevelGuards = parseRequiredTopLevelGuards(
    txRequiredTopLevelGuards ?? [],
  )
  // only a sub-transaction body has required top-level guards
  validate(
    isSubTransaction || requiredTopLevelGuards.length === 0,
    InvalidDataReason.TX_REQUIRED_TOP_LEVEL_GUARDS_NOT_ALLOWED,
  )

  // direct deposits
  // we can't check here, but direct deposit map keys (derived from stake credentials) should be in CBOR canonical ordering
  const directDeposits = parseDirectDeposits(txDirectDeposits ?? [])

  // account balance intervals
  // we can't check here, but interval map keys (derived from stake credentials) should be in CBOR canonical ordering
  const accountBalanceIntervals = parseAccountBalanceIntervals(
    txAccountBalanceIntervals ?? [],
  )

  // starting account balance intervals
  if (isSubTransaction) {
    validate(
      txStartingAccountBalanceIntervals == null,
      InvalidDataReason.SUB_TRANSACTION_STARTING_ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
    )
  }
  const startingAccountBalanceIntervals = parseAccountBalanceIntervals(
    txStartingAccountBalanceIntervals ?? [],
  )

  return {
    network,
    inputs,
    outputs,
    ttl,
    auxiliaryData,
    validityIntervalStart,
    withdrawals,
    certificates,
    fee,
    mint,
    scriptDataHashHex,
    collateralInputs,
    requiredSigners,
    requiredSignersFormat,
    includeNetworkId,
    collateralOutput,
    totalCollateral,
    referenceInputs,
    votingProcedures,
    treasury,
    donation,
    subTransactions,
    requiredTopLevelGuards,
    directDeposits,
    accountBalanceIntervals,
    startingAccountBalanceIntervals,
  }
}

export function parseTransaction(
  tx: Transaction,
  tagCborSets = false,
): ParsedTransaction {
  return parseTransactionBody(tx, TxBodyKind.TRANSACTION, tagCborSets)
}

function parseTxOptions(
  options: TransactionOptions | undefined,
): ParsedTransactionOptions {
  return {
    tagCborSets:
      options?.tagCborSets == null
        ? false
        : parseBoolean(
            options.tagCborSets,
            InvalidDataReason.TX_OPTIONS_INVALID_TAG_CBOR_SETS,
          ),
  }
}

function validateTxForSigningMode(
  tx: ParsedTransaction,
  signingMode: TransactionSigningMode,
): void {
  // Additional restrictions based on signing mode
  switch (signingMode) {
    case TransactionSigningMode.ORDINARY_TRANSACTION: {
      // pool registrations have separate signing modes
      validate(
        tx.certificates.every(
          (certificate) =>
            certificate.type !== CertificateType.STAKE_POOL_REGISTRATION,
        ),
        InvalidDataReason.SIGN_MODE_ORDINARY__POOL_REGISTRATION_NOT_ALLOWED,
      )
      // certificate credentials given by paths
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.STAKE_REGISTRATION:
            case CertificateType.STAKE_REGISTRATION_CONWAY:
            case CertificateType.STAKE_DEREGISTRATION:
            case CertificateType.STAKE_DEREGISTRATION_CONWAY:
            case CertificateType.STAKE_DELEGATION:
            case CertificateType.VOTE_DELEGATION:
            case CertificateType.STAKE_POOL_AND_DREP_DELEGATION:
            case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_STAKE_POOL:
            case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_DREP:
            case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_STAKE_POOL_AND_DREP:
              return (
                certificate.stakeCredential.type === CredentialType.KEY_PATH
              )
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_ORDINARY__CERTIFICATE_STAKE_CREDENTIAL_ONLY_AS_PATH,
      )
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.AUTHORIZE_COMMITTEE_HOT:
            case CertificateType.RESIGN_COMMITTEE_COLD:
              return certificate.coldCredential.type === CredentialType.KEY_PATH
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_ORDINARY__CERTIFICATE_COMMITTEE_COLD_CREDENTIAL_ONLY_AS_PATH,
      )
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.DREP_REGISTRATION:
            case CertificateType.DREP_DEREGISTRATION:
            case CertificateType.DREP_UPDATE:
              return certificate.dRepCredential.type === CredentialType.KEY_PATH
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_ORDINARY__CERTIFICATE_DREP_CREDENTIAL_ONLY_AS_PATH,
      )
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.STAKE_POOL_RETIREMENT:
              return (
                certificate.poolCredential.type === PoolKeyType.DEVICE_OWNED
              )
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_ORDINARY__POOL_RETIREMENT_POOL_KEY_ONLY_AS_PATH,
      )

      // withdrawals as paths
      validate(
        tx.withdrawals.every(
          (withdrawal) =>
            withdrawal.stakeCredential.type === CredentialType.KEY_PATH,
        ),
        InvalidDataReason.SIGN_MODE_ORDINARY__WITHDRAWAL_ONLY_AS_PATH,
      )
      // cannot have collateralInputs in the tx
      validate(
        tx.collateralInputs.length === 0,
        InvalidDataReason.SIGN_MODE_ORDINARY__COLLATERAL_INPUTS_NOT_ALLOWED,
      )

      // cannot have collateral output in the tx
      validate(
        tx.collateralOutput == null,
        InvalidDataReason.SIGN_MODE_ORDINARY__COLLATERAL_OUTPUT_NOT_ALLOWED,
      )

      // cannot have total collateral in the tx
      validate(
        tx.totalCollateral == null,
        InvalidDataReason.SIGN_MODE_ORDINARY__TOTAL_COLLATERAL_NOT_ALLOWED,
      )

      // cannot have reference input in the tx
      validate(
        tx.referenceInputs.length === 0,
        InvalidDataReason.SIGN_MODE_ORDINARY__REFERENCE_INPUTS_NOT_ALLOWED,
      )

      // voting procedure voter must be given by path
      validate(
        tx.votingProcedures.every((voterVotes) => {
          switch (voterVotes.voter.type) {
            case VoterType.COMMITTEE_KEY_PATH:
            case VoterType.DREP_KEY_PATH:
            case VoterType.STAKE_POOL_KEY_PATH:
              return true
            default:
              return false
          }
        }),
        InvalidDataReason.SIGN_MODE_ORDINARY__VOTER_ONLY_AS_PATH,
      )

      break
    }

    case TransactionSigningMode.MULTISIG_TRANSACTION: {
      // only third-party outputs
      validate(
        tx.outputs.every(
          (output) =>
            output.destination.type === TxOutputDestinationType.THIRD_PARTY,
        ),
        InvalidDataReason.SIGN_MODE_MULTISIG__DEVICE_OWNED_ADDRESS_NOT_ALLOWED,
      )
      // pool registrations have separate signing modes
      validate(
        tx.certificates.every(
          (certificate) =>
            certificate.type !== CertificateType.STAKE_POOL_REGISTRATION,
        ),
        InvalidDataReason.SIGN_MODE_MULTISIG__POOL_REGISTRATION_NOT_ALLOWED,
      )
      // pool retirement is not allowed
      validate(
        tx.certificates.every(
          (certificate) =>
            certificate.type !== CertificateType.STAKE_POOL_RETIREMENT,
        ),
        InvalidDataReason.SIGN_MODE_MULTISIG__POOL_RETIREMENT_NOT_ALLOWED,
      )
      // certificate credentials given by scripts
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.STAKE_REGISTRATION:
            case CertificateType.STAKE_REGISTRATION_CONWAY:
            case CertificateType.STAKE_DEREGISTRATION:
            case CertificateType.STAKE_DEREGISTRATION_CONWAY:
            case CertificateType.STAKE_DELEGATION:
            case CertificateType.VOTE_DELEGATION:
            case CertificateType.STAKE_POOL_AND_DREP_DELEGATION:
            case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_STAKE_POOL:
            case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_DREP:
            case CertificateType.ACCOUNT_REGISTRATION_DELEGATION_TO_STAKE_POOL_AND_DREP:
              return (
                certificate.stakeCredential.type === CredentialType.SCRIPT_HASH
              )
            case CertificateType.AUTHORIZE_COMMITTEE_HOT:
            case CertificateType.RESIGN_COMMITTEE_COLD:
              return (
                certificate.coldCredential.type === CredentialType.SCRIPT_HASH
              )
            case CertificateType.DREP_REGISTRATION:
            case CertificateType.DREP_DEREGISTRATION:
            case CertificateType.DREP_UPDATE:
              return (
                certificate.dRepCredential.type === CredentialType.SCRIPT_HASH
              )
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_MULTISIG__CERTIFICATE_CREDENTIAL_ONLY_AS_SCRIPT,
      )
      // withdrawals as scripts
      validate(
        tx.withdrawals.every(
          (withdrawal) =>
            withdrawal.stakeCredential.type === CredentialType.SCRIPT_HASH,
        ),
        InvalidDataReason.SIGN_MODE_MULTISIG__WITHDRAWAL_ONLY_AS_SCRIPT,
      )
      // cannot have collateralInputs in the tx
      validate(
        tx.collateralInputs.length === 0,
        InvalidDataReason.SIGN_MODE_MULTISIG__COLLATERAL_INPUTS_NOT_ALLOWED,
      )

      // cannot have collateral output in the tx
      validate(
        tx.collateralOutput == null,
        InvalidDataReason.SIGN_MODE_MULTISIG__COLLATERAL_OUTPUT_NOT_ALLOWED,
      )

      // cannot have total collateral in the tx
      validate(
        tx.totalCollateral == null,
        InvalidDataReason.SIGN_MODE_MULTISIG__TOTAL_COLLATERAL_NOT_ALLOWED,
      )

      // cannot have reference inputs in the tx
      validate(
        tx.referenceInputs.length === 0,
        InvalidDataReason.SIGN_MODE_MULTISIG__REFERENCE_INPUTS_NOT_ALLOWED,
      )

      // voting procedure voter must be given by script hash
      validate(
        tx.votingProcedures.every((voterVotes) => {
          switch (voterVotes.voter.type) {
            case VoterType.COMMITTEE_SCRIPT_HASH:
            case VoterType.DREP_SCRIPT_HASH:
              return true
            default:
              return false
          }
        }),
        InvalidDataReason.SIGN_MODE_MULTISIG__VOTER_ONLY_AS_SCRIPT,
      )

      // direct deposits not as paths
      validate(
        tx.directDeposits.every(
          (deposit) => deposit.stakeCredential.type !== CredentialType.KEY_PATH,
        ),
        InvalidDataReason.SIGN_MODE_MULTISIG__DIRECT_DEPOSIT_AS_PATH_NOT_ALLOWED,
      )
      // account balance intervals not as paths
      validate(
        [
          ...tx.accountBalanceIntervals,
          ...tx.startingAccountBalanceIntervals,
        ].every(
          (interval) =>
            interval.stakeCredential.type !== CredentialType.KEY_PATH,
        ),
        InvalidDataReason.SIGN_MODE_MULTISIG__ACCOUNT_BALANCE_INTERVAL_AS_PATH_NOT_ALLOWED,
      )

      break
    }

    case TransactionSigningMode.POOL_REGISTRATION_AS_OWNER: {
      // all these restrictions are due to the fact that pool owner signature
      // *might* accidentally/maliciously sign another part of tx
      // but we are not showing these parts to the user

      // input should not be given with a path
      // the path is not used, but we check just to avoid potential confusion of developers using this
      validate(
        tx.inputs.every((inp) => inp.path == null),
        InvalidDataReason.SIGN_MODE_POOL_OWNER__INPUT_WITH_PATH_NOT_ALLOWED,
      )
      // cannot have change output in the tx, all is paid by the pool operator
      validate(
        tx.outputs.every(
          (out) => out.destination.type === TxOutputDestinationType.THIRD_PARTY,
        ),
        InvalidDataReason.SIGN_MODE_POOL_OWNER__DEVICE_OWNED_ADDRESS_NOT_ALLOWED,
      )

      // no datum in outputs
      validate(
        tx.outputs.every((out) => out.datum == null),
        InvalidDataReason.SIGN_MODE_POOL_OWNER__DATUM_NOT_ALLOWED,
      )
      // no reference script in outputs
      validate(
        tx.outputs.every((out) => out.referenceScriptHex == null),
        InvalidDataReason.SIGN_MODE_POOL_OWNER__REFERENCE_SCRIPT_NOT_ALLOWED,
      )

      // only a single certificate that is pool registration
      validate(
        tx.certificates.length === 1,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__SINGLE_POOL_REG_CERTIFICATE_REQUIRED,
      )
      tx.certificates.forEach((certificate) => {
        validate(
          certificate.type === CertificateType.STAKE_POOL_REGISTRATION,
          InvalidDataReason.SIGN_MODE_POOL_OWNER__SINGLE_POOL_REG_CERTIFICATE_REQUIRED,
        )
        validate(
          certificate.pool.poolKey.type === PoolKeyType.THIRD_PARTY,
          InvalidDataReason.SIGN_MODE_POOL_OWNER__THIRD_PARTY_POOL_KEY_REQUIRED,
        )
        validate(
          certificate.pool.owners.filter(
            (o) => o.type === PoolOwnerType.DEVICE_OWNED,
          ).length === 1,
          InvalidDataReason.SIGN_MODE_POOL_OWNER__SINGLE_DEVICE_OWNER_REQUIRED,
        )
      })

      // cannot have withdrawal in the tx
      validate(
        tx.withdrawals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__WITHDRAWALS_NOT_ALLOWED,
      )

      // cannot have mint in the tx
      validate(
        tx.mint == null,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__MINT_NOT_ALLOWED,
      )

      // cannot have script data hash in the tx
      validate(
        tx.scriptDataHashHex == null,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__SCRIPT_DATA_HASH_NOT_ALLOWED,
      )

      // cannot have collateralInputs in the tx
      validate(
        tx.collateralInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__COLLATERAL_INPUTS_NOT_ALLOWED,
      )

      // cannot have required signers in the tx
      validate(
        tx.requiredSigners.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__REQUIRED_SIGNERS_NOT_ALLOWED,
      )

      // cannot have collateral output in the tx
      validate(
        tx.collateralOutput == null,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__COLLATERAL_OUTPUT_NOT_ALLOWED,
      )

      // cannot have total collateral in the tx
      validate(
        tx.totalCollateral == null,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__TOTAL_COLLATERAL_NOT_ALLOWED,
      )

      // cannot have reference inputs in the tx
      validate(
        tx.referenceInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__REFERENCE_INPUTS_NOT_ALLOWED,
      )

      // cannot have voting procedures in the tx
      validate(
        tx.votingProcedures.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__VOTING_PROCEDURES_NOT_ALLOWED,
      )

      // cannot have treasury in the tx
      validate(
        tx.treasury == null,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__TREASURY_NOT_ALLOWED,
      )

      // cannot have donation in the tx
      validate(
        tx.donation == null,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__DONATION_NOT_ALLOWED,
      )

      // cannot have sub-transactions in the tx
      validate(
        tx.subTransactions.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__SUB_TRANSACTIONS_NOT_ALLOWED,
      )

      // cannot have direct deposits in the tx
      validate(
        tx.directDeposits.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__DIRECT_DEPOSITS_NOT_ALLOWED,
      )

      // cannot have account balance intervals in the tx
      validate(
        tx.accountBalanceIntervals.length === 0 &&
          tx.startingAccountBalanceIntervals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OWNER__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      )

      break
    }

    case TransactionSigningMode.POOL_REGISTRATION_AS_OPERATOR: {
      // Most of these restrictions are necessary in TransactionSigningMode.POOL_REGISTRATION_AS_OWNER,
      // and since pool owner signatures will be added to the same tx body, we need the restrictions here, too
      // (we don't want to let operator sign a tx that pool owners will not be able to sign).

      // no datum in outputs
      validate(
        tx.outputs.every((out) => out.datum == null),
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__DATUM_NOT_ALLOWED,
      )
      // no reference script in outputs
      validate(
        tx.outputs.every((out) => out.referenceScriptHex == null),
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__REFERENCE_SCRIPT_NOT_ALLOWED,
      )

      // only a single certificate that is pool registration
      validate(
        tx.certificates.length === 1,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__SINGLE_POOL_REG_CERTIFICATE_REQUIRED,
      )
      tx.certificates.forEach((certificate) => {
        validate(
          certificate.type === CertificateType.STAKE_POOL_REGISTRATION,
          InvalidDataReason.SIGN_MODE_POOL_OPERATOR__SINGLE_POOL_REG_CERTIFICATE_REQUIRED,
        )
        validate(
          certificate.pool.poolKey.type === PoolKeyType.DEVICE_OWNED,
          InvalidDataReason.SIGN_MODE_POOL_OPERATOR__DEVICE_OWNED_POOL_KEY_REQUIRED,
        )
        validate(
          certificate.pool.owners.filter(
            (o) => o.type === PoolOwnerType.DEVICE_OWNED,
          ).length === 0,
          InvalidDataReason.SIGN_MODE_POOL_OPERATOR__DEVICE_OWNED_POOL_OWNER_NOT_ALLOWED,
        )
      })

      // cannot have withdrawal in the tx
      validate(
        tx.withdrawals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__WITHDRAWALS_NOT_ALLOWED,
      )

      // cannot have mint in the tx
      validate(
        tx.mint == null,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__MINT_NOT_ALLOWED,
      )

      // cannot have script data hash in the tx
      validate(
        tx.scriptDataHashHex == null,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__SCRIPT_DATA_HASH_NOT_ALLOWED,
      )

      // cannot have collateralInputs in the tx
      validate(
        tx.collateralInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__COLLATERAL_INPUTS_NOT_ALLOWED,
      )

      // cannot have required signers in the tx
      validate(
        tx.requiredSigners.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__REQUIRED_SIGNERS_NOT_ALLOWED,
      )

      // cannot have collateral output in the tx
      validate(
        tx.collateralOutput == null,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__COLLATERAL_OUTPUT_NOT_ALLOWED,
      )

      // cannot have total collateral in the tx
      validate(
        tx.totalCollateral == null,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__TOTAL_COLLATERAL_NOT_ALLOWED,
      )

      // cannot have reference inputs in the tx
      validate(
        tx.referenceInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__REFERENCE_INPUTS_NOT_ALLOWED,
      )

      // cannot have voting procedures in the tx
      validate(
        tx.votingProcedures.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__VOTING_PROCEDURES_NOT_ALLOWED,
      )

      // cannot have treasury in the tx
      validate(
        tx.treasury == null,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__TREASURY_NOT_ALLOWED,
      )

      // cannot have donation in the tx
      validate(
        tx.donation == null,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__DONATION_NOT_ALLOWED,
      )

      // cannot have sub-transactions in the tx
      validate(
        tx.subTransactions.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__SUB_TRANSACTIONS_NOT_ALLOWED,
      )

      // cannot have direct deposits in the tx
      validate(
        tx.directDeposits.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__DIRECT_DEPOSITS_NOT_ALLOWED,
      )

      // cannot have account balance intervals in the tx
      validate(
        tx.accountBalanceIntervals.length === 0 &&
          tx.startingAccountBalanceIntervals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_OPERATOR__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      )

      break
    }

    case TransactionSigningMode.POOL_REGISTRATION_AS_PAYER: {
      // Mirrors POOL_REGISTRATION_AS_OPERATOR's restrictions -- the payer's tx
      // body must stay just as narrowly scoped, since owners/operator may add
      // their own witness to this same tx body afterwards. The only semantic
      // difference from operator is the pool key: the payer never holds the
      // cold key, so it must be given as a hash, never a path.

      // no datum in outputs
      validate(
        tx.outputs.every((out) => out.datum == null),
        InvalidDataReason.SIGN_MODE_POOL_PAYER__DATUM_NOT_ALLOWED,
      )
      // no reference script in outputs
      validate(
        tx.outputs.every((out) => out.referenceScriptHex == null),
        InvalidDataReason.SIGN_MODE_POOL_PAYER__REFERENCE_SCRIPT_NOT_ALLOWED,
      )

      // only a single certificate that is pool registration
      validate(
        tx.certificates.length === 1,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__SINGLE_POOL_REG_CERTIFICATE_REQUIRED,
      )
      tx.certificates.forEach((certificate) => {
        validate(
          certificate.type === CertificateType.STAKE_POOL_REGISTRATION,
          InvalidDataReason.SIGN_MODE_POOL_PAYER__SINGLE_POOL_REG_CERTIFICATE_REQUIRED,
        )
        validate(
          certificate.pool.poolKey.type === PoolKeyType.THIRD_PARTY,
          InvalidDataReason.SIGN_MODE_POOL_PAYER__THIRD_PARTY_POOL_KEY_REQUIRED,
        )
        validate(
          certificate.pool.owners.filter(
            (o) => o.type === PoolOwnerType.DEVICE_OWNED,
          ).length === 0,
          InvalidDataReason.SIGN_MODE_POOL_PAYER__DEVICE_OWNED_POOL_OWNER_NOT_ALLOWED,
        )
      })

      // cannot have withdrawal in the tx
      validate(
        tx.withdrawals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__WITHDRAWALS_NOT_ALLOWED,
      )

      // cannot have mint in the tx
      validate(
        tx.mint == null,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__MINT_NOT_ALLOWED,
      )

      // cannot have script data hash in the tx
      validate(
        tx.scriptDataHashHex == null,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__SCRIPT_DATA_HASH_NOT_ALLOWED,
      )

      // cannot have collateralInputs in the tx
      validate(
        tx.collateralInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__COLLATERAL_INPUTS_NOT_ALLOWED,
      )

      // cannot have required signers in the tx
      validate(
        tx.requiredSigners.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__REQUIRED_SIGNERS_NOT_ALLOWED,
      )

      // cannot have collateral output in the tx
      validate(
        tx.collateralOutput == null,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__COLLATERAL_OUTPUT_NOT_ALLOWED,
      )

      // cannot have total collateral in the tx
      validate(
        tx.totalCollateral == null,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__TOTAL_COLLATERAL_NOT_ALLOWED,
      )

      // cannot have reference inputs in the tx
      validate(
        tx.referenceInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__REFERENCE_INPUTS_NOT_ALLOWED,
      )

      // cannot have voting procedures in the tx
      validate(
        tx.votingProcedures.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__VOTING_PROCEDURES_NOT_ALLOWED,
      )

      // cannot have treasury in the tx
      validate(
        tx.treasury == null,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__TREASURY_NOT_ALLOWED,
      )

      // cannot have donation in the tx
      validate(
        tx.donation == null,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__DONATION_NOT_ALLOWED,
      )

      // cannot have sub-transactions in the tx
      validate(
        tx.subTransactions.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__SUB_TRANSACTIONS_NOT_ALLOWED,
      )

      // cannot have direct deposits in the tx
      validate(
        tx.directDeposits.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__DIRECT_DEPOSITS_NOT_ALLOWED,
      )

      // cannot have account balance intervals in the tx
      validate(
        tx.accountBalanceIntervals.length === 0 &&
          tx.startingAccountBalanceIntervals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      )

      // a CIP-36 registration is signed with a staking key,
      // but the payer witnesses only its payment keys
      validate(
        tx.auxiliaryData?.type !== TxAuxiliaryDataType.CIP36_REGISTRATION,
        InvalidDataReason.SIGN_MODE_POOL_PAYER__CIP36_REGISTRATION_NOT_ALLOWED,
      )

      break
    }

    case TransactionSigningMode.POOL_RETIREMENT_AS_PAYER: {
      // The payer holds neither the pool's cold key nor any other credential in
      // this transaction, so the pool key must be given as a hash. Unlike
      // registration's payer mode, retirement certificates carry no
      // witness-shareable credential, so several of them may be combined here.

      // no datum in outputs
      validate(
        tx.outputs.every((out) => out.datum == null),
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__DATUM_NOT_ALLOWED,
      )
      // no reference script in outputs
      validate(
        tx.outputs.every((out) => out.referenceScriptHex == null),
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__REFERENCE_SCRIPT_NOT_ALLOWED,
      )

      // only pool retirement certificates, each with a hash pool key
      validate(
        tx.certificates.length > 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__ONLY_POOL_RETIREMENT_CERTIFICATES_ALLOWED,
      )
      tx.certificates.forEach((certificate) => {
        validate(
          certificate.type === CertificateType.STAKE_POOL_RETIREMENT,
          InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__ONLY_POOL_RETIREMENT_CERTIFICATES_ALLOWED,
        )
        validate(
          certificate.poolCredential.type === PoolKeyType.THIRD_PARTY,
          InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__POOL_KEY_HASH_REQUIRED,
        )
      })

      // cannot have withdrawal in the tx
      validate(
        tx.withdrawals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__WITHDRAWALS_NOT_ALLOWED,
      )

      // cannot have mint in the tx
      validate(
        tx.mint == null,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__MINT_NOT_ALLOWED,
      )

      // cannot have script data hash in the tx
      validate(
        tx.scriptDataHashHex == null,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__SCRIPT_DATA_HASH_NOT_ALLOWED,
      )

      // cannot have collateralInputs in the tx
      validate(
        tx.collateralInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__COLLATERAL_INPUTS_NOT_ALLOWED,
      )

      // cannot have required signers in the tx
      validate(
        tx.requiredSigners.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__REQUIRED_SIGNERS_NOT_ALLOWED,
      )

      // cannot have collateral output in the tx
      validate(
        tx.collateralOutput == null,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__COLLATERAL_OUTPUT_NOT_ALLOWED,
      )

      // cannot have total collateral in the tx
      validate(
        tx.totalCollateral == null,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__TOTAL_COLLATERAL_NOT_ALLOWED,
      )

      // cannot have reference inputs in the tx
      validate(
        tx.referenceInputs.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__REFERENCE_INPUTS_NOT_ALLOWED,
      )

      // cannot have voting procedures in the tx
      validate(
        tx.votingProcedures.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__VOTING_PROCEDURES_NOT_ALLOWED,
      )

      // cannot have treasury in the tx
      validate(
        tx.treasury == null,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__TREASURY_NOT_ALLOWED,
      )

      // cannot have donation in the tx
      validate(
        tx.donation == null,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__DONATION_NOT_ALLOWED,
      )

      // cannot have sub-transactions in the tx
      validate(
        tx.subTransactions.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__SUB_TRANSACTIONS_NOT_ALLOWED,
      )

      // cannot have direct deposits in the tx
      validate(
        tx.directDeposits.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__DIRECT_DEPOSITS_NOT_ALLOWED,
      )

      // cannot have account balance intervals in the tx
      validate(
        tx.accountBalanceIntervals.length === 0 &&
          tx.startingAccountBalanceIntervals.length === 0,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__ACCOUNT_BALANCE_INTERVALS_NOT_ALLOWED,
      )

      // a CIP-36 registration is signed with a staking key,
      // but the payer witnesses only its payment keys
      validate(
        tx.auxiliaryData?.type !== TxAuxiliaryDataType.CIP36_REGISTRATION,
        InvalidDataReason.SIGN_MODE_POOL_RETIREMENT_PAYER__CIP36_REGISTRATION_NOT_ALLOWED,
      )

      break
    }

    case TransactionSigningMode.PLUTUS_TRANSACTION: {
      // pool registrations not allowed to be combined with Plutus
      validate(
        tx.certificates.every(
          (certificate) =>
            certificate.type !== CertificateType.STAKE_POOL_REGISTRATION,
        ),
        InvalidDataReason.SIGN_MODE_PLUTUS__POOL_REGISTRATION_NOT_ALLOWED,
      )
      // pool retirement pool key given by path; the hash form belongs to
      // TransactionSigningMode.POOL_RETIREMENT_AS_PAYER
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.STAKE_POOL_RETIREMENT:
              return (
                certificate.poolCredential.type === PoolKeyType.DEVICE_OWNED
              )
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_PLUTUS__POOL_RETIREMENT_POOL_KEY_ONLY_AS_PATH,
      )

      break
    }

    case TransactionSigningMode.UNRESTRICTED_TRANSACTION: {
      // pool registrations require dedicated modes
      validate(
        tx.certificates.every(
          (certificate) =>
            certificate.type !== CertificateType.STAKE_POOL_REGISTRATION,
        ),
        InvalidDataReason.SIGN_MODE_UNRESTRICTED__POOL_REGISTRATION_NOT_ALLOWED,
      )
      // pool retirement pool key given by path; the hash form belongs to
      // TransactionSigningMode.POOL_RETIREMENT_AS_PAYER
      validate(
        tx.certificates.every((certificate) => {
          switch (certificate.type) {
            case CertificateType.STAKE_POOL_RETIREMENT:
              return (
                certificate.poolCredential.type === PoolKeyType.DEVICE_OWNED
              )
            default:
              return true
          }
        }),
        InvalidDataReason.SIGN_MODE_UNRESTRICTED__POOL_RETIREMENT_POOL_KEY_ONLY_AS_PATH,
      )

      break
    }

    default:
      unreachable(signingMode)
  }
}

export function parseSignTransactionRequest(
  request: SignTransactionRequest,
): ParsedSigningRequest {
  const options = parseTxOptions(request.options)
  const tx = parseTransaction(request.tx, options.tagCborSets)
  const additionalWitnessPaths = parseAdditionalWitnessPaths(
    request.additionalWitnessPaths ?? [],
  )
  const signingMode =
    request.signingMode != null
      ? parseSigningMode(request.signingMode)
      : inferSigningMode(tx, additionalWitnessPaths)

  // the signing mode rules do not apply to the sub-transaction bodies;
  // validateNestedSubTransactionBody has their rules
  validateTxForSigningMode(tx, signingMode)

  return {
    tx,
    bodyKind: TxBodyKind.TRANSACTION,
    signingMode,
    additionalWitnessPaths,
    options,
  }
}

const POOL_SIGNING_MODES: TransactionSigningMode[] = [
  TransactionSigningMode.POOL_REGISTRATION_AS_OWNER,
  TransactionSigningMode.POOL_REGISTRATION_AS_OPERATOR,
  TransactionSigningMode.POOL_REGISTRATION_AS_PAYER,
  TransactionSigningMode.POOL_RETIREMENT_AS_PAYER,
]

export function parseSignSubTransactionRequest(
  request: SignSubTransactionRequest,
): ParsedSigningRequest {
  const tx = parseTransactionBody(request.tx, TxBodyKind.SUB_TRANSACTION)
  const additionalWitnessPaths = parseAdditionalWitnessPaths(
    request.additionalWitnessPaths ?? [],
  )
  const signingMode =
    request.signingMode != null
      ? parseSigningMode(request.signingMode)
      : inferSigningMode(tx, additionalWitnessPaths)
  const options = parseTxOptions(request.options)

  // the device denies the pool signing modes for a sub-transaction body
  validate(
    !POOL_SIGNING_MODES.includes(signingMode),
    InvalidDataReason.SUB_TRANSACTION_POOL_SIGNING_MODE_NOT_ALLOWED,
  )
  // the top-level collateral covers the scripts of a sub-transaction, so the
  // collateral rules of these signing modes do not exclude Plutus
  validate(
    tx.scriptDataHashHex == null ||
      (signingMode !== TransactionSigningMode.ORDINARY_TRANSACTION &&
        signingMode !== TransactionSigningMode.MULTISIG_TRANSACTION),
    InvalidDataReason.SUB_TRANSACTION_SCRIPT_DATA_HASH_NOT_ALLOWED,
  )
  validateTxForSigningMode(tx, signingMode)

  return {
    tx,
    bodyKind: TxBodyKind.SUB_TRANSACTION,
    signingMode,
    additionalWitnessPaths,
    options,
  }
}
