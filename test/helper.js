const { ethers } = require('hardhat');
const { solidityPacked, keccak256, TypedDataEncoder } = ethers;


const WITHDRAW_AUTHORIZATION_TYPES = {
    WithdrawAuthorization: [
        { name: "user", type: "address" },
        { name: "token", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "systemTaskId", type: "uint256" },
        { name: "deadline", type: "uint256" },
        { name: "nonce", type: "uint256" }
    ]
};

function generateRandomNonce() {
    // const randomBytes = crypto.randomBytes(32);

    // console.log("randomBytes", randomBytes.toString('hex'));
    // return randomBytes.toString('hex');
    return Math.floor(Math.random() * 1000000).toString();

}

function createDomain(contractAddress, chainId) {
    return {
        name: "Lunchpad",
        version: "1",
        chainId: chainId,
        verifyingContract: contractAddress
    };
}

async function signAuthorization(signer, contractAddress, chainId, authorization) {
    const domain = createDomain(contractAddress, chainId);
    const types = { WithdrawAuthorization: WITHDRAW_AUTHORIZATION_TYPES.WithdrawAuthorization };
    if (typeof signer._signTypedData === 'function') {
        // v5
        return await signer._signTypedData(domain, types, authorization);
    } else if (typeof signer.signTypedData === 'function') {
        // v6
        return await signer.signTypedData(domain, types, authorization);
    } else {
        throw new Error('Unsupported ethers version for signTypedData');
    }
}

function createAuthorization(user, token, amount, systemTaskId, deadline, nonce) {
    return { user, token, amount, systemTaskId, deadline, nonce };
}

module.exports = {
    WITHDRAW_AUTHORIZATION_TYPES,
    generateRandomNonce,
    createDomain,
    signAuthorization,
    createAuthorization
};