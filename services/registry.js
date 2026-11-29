const { MockLandRecord, MockLayoutApproval, MockBankAccount } = require("../model/MockRegistry");
const { normalizeRegistration } = require("./textMatch");

// Simulates a bank "penny drop" check: returns the account holder's name as the bank has it.
async function verifyBankAccount(accountNumber, ifsc) {
    const account = await MockBankAccount.findOne({
        accountNumber: String(accountNumber).replace(/\s+/g, ""),
        ifsc: String(ifsc).toUpperCase().trim(),
    });
    return account ? { holderName: account.holderName } : null;
}

async function lookupLandRecord(state, surveyNumber) {
    if (!state || !surveyNumber) return null;
    const records = await MockLandRecord.find({ state: new RegExp(`^${escapeRegex(state)}$`, "i") });
    const wanted = normalizeRegistration(surveyNumber);
    return records.find((r) => normalizeRegistration(r.surveyNumber) === wanted) || null;
}

async function lookupLayoutApproval(approvalNumber) {
    if (!approvalNumber) return null;
    const wanted = normalizeRegistration(approvalNumber);
    const approvals = await MockLayoutApproval.find();
    return approvals.find((a) => normalizeRegistration(a.approvalNumber) === wanted) || null;
}

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = { verifyBankAccount, lookupLandRecord, lookupLayoutApproval, escapeRegex };
