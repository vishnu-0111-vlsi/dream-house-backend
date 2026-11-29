const PDFDocument = require("pdfkit");
const config = require("../config");

function buildAgreementPdf({ payment, property, buyer, owner }) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: 56 });
        const chunks = [];
        doc.on("data", (c) => chunks.push(c));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const isRent = property.listingType === "rent";
        doc.fontSize(20).fillColor("#0b2545").text(config.brandName, { align: "center" });
        doc.moveDown(0.3).fontSize(14).fillColor("#8a6d1d")
            .text(isRent ? "Rental Token Agreement" : "Sale Token Agreement", { align: "center" });
        doc.moveDown(0.3).fontSize(9).fillColor("#666")
            .text("DEMO DOCUMENT - generated for demonstration; not a legal instrument.", { align: "center" });

        doc.moveDown(1.2).fillColor("black").fontSize(11);
        const line = (label, value) => doc.font("Helvetica-Bold").text(`${label}: `, { continued: true }).font("Helvetica").text(String(value ?? "-"));
        line("Agreement reference", payment.simulatedRef);
        line("Date", new Date(payment.createdAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }));
        line("Owner", owner.name);
        line("Buyer / tenant", buyer.name);
        line("Property", property.title);
        line("Address", `${property.address}, ${property.locality}, ${property.city}`);
        line(isRent ? "Monthly rent" : "Sale price", `INR ${property.price.toLocaleString("en-IN")}`);
        line("Token amount (held in escrow)", `INR ${payment.amount.toLocaleString("en-IN")}`);
        line("Payee account", `${payment.payee.holderName} (XXXX${payment.payee.accountLast4})`);

        doc.moveDown(1).font("Helvetica-Bold").text("Terms");
        doc.font("Helvetica").list([
            "The token was paid only after both parties checked in at the property and confirmed the visit with a one-time code.",
            "The token is held by the platform and released to the owner's verified bank account only after both parties sign.",
            "If either party cancels before both sign, or the listing is found to be fraudulent, the token is refunded in full.",
            "The payee account holder name matches the owner's verified identity, and the owner's ownership documents were verified by the platform.",
        ]);

        doc.moveDown(1).font("Helvetica-Bold").text("Signatures");
        const sig = (who, name, at) =>
            doc.font("Helvetica").text(`${who}: ${at ? `${name} (e-signed ${new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST)` : "pending"}`);
        sig("Owner", payment.agreement?.ownerSignature, payment.agreement?.ownerSignedAt);
        sig("Buyer / tenant", payment.agreement?.buyerSignature, payment.agreement?.buyerSignedAt);
        line("Escrow status", payment.status.toUpperCase());
        doc.end();
    });
}

module.exports = { buildAgreementPdf };
