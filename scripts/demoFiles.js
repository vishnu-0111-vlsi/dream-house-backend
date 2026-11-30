// Writes sample photos and a sale deed to demo-files/ for testing the website by hand
// (see MANUAL-TEST.md): the owner's real photos and deed, and the scammer's edited copies.
const fs = require("fs");
const path = require("path");
const { propertyPhoto, editedCopy, ownershipDocument } = require("./lib/demoAssets");

const OUT = path.join(__dirname, "..", "demo-files");

async function main() {
    fs.mkdirSync(OUT, { recursive: true });
    const living = await propertyPhoto(9101, "Lake View Residency - living room");
    const bedroom = await propertyPhoto(9102, "Lake View Residency - bedroom");
    const files = {
        "1-owner-living-room.jpg": living,
        "2-owner-bedroom.jpg": bedroom,
        "3-owner-balcony.jpg": await propertyPhoto(9103, "Lake View Residency - balcony"),
        "4-owner-sale-deed.png": await ownershipDocument({
            ownerName: "Meera Reddy",
            address: "Flat 302, Lake View Residency, Madhapur, Hyderabad",
            registrationNumber: "TS/HYD/4521/2021",
        }),
        "5-scammer-stolen-living-room.jpg": await editedCopy(living),
        "6-scammer-stolen-bedroom.jpg": await editedCopy(bedroom),
        "7-scammer-other-photo.jpg": await propertyPhoto(9201, "Hill Top Towers - hall"),
    };
    for (const [name, buffer] of Object.entries(files)) fs.writeFileSync(path.join(OUT, name), buffer);
    console.log(`Wrote ${Object.keys(files).length} files to ${OUT}`);
    console.log("Files 5 and 6 are resized, brightened copies of 1 and 2: different files, same photo.");
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
