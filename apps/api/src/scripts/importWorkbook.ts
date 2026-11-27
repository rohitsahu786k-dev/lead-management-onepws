import ExcelJS from 'exceljs';
import argon2 from 'argon2';
import {
  BUSINESS_UNITS,
  MARKETERS,
  SYSTEM_ROLE_DEFAULTS,
  getProductBucket,
  inrToMinor,
  normalizeDateString,
  normalizeSource,
  parseAmountINR,
} from '@onepws/shared';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { LeadModel } from '../models/Lead.js';
import { UserModel } from '../models/User.js';
import {
  OpportunityModel,
  RoleDefinitionModel,
  SfReconciliationRowModel,
  SystemConfigModel,
} from '../models/Entities.js';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../services/seeder.js';

function cellToString(val: unknown): string {
  if (val == null) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    const obj = val as any;
    if (obj.richText && Array.isArray(obj.richText)) {
      return obj.richText.map((r: any) => String(r.text || '')).join('').trim();
    }
    if (obj.text !== undefined) return cellToString(obj.text);
    if (obj.result !== undefined) return cellToString(obj.result);
    if (obj.hyperlink !== undefined) {
      return String(obj.hyperlink).replace(/^mailto:/i, '').trim();
    }
    return '';
  }
  return String(val).trim();
}

async function runImport() {
  const filePath = process.argv[2];
  if (!filePath) {
    console.error('Usage: tsx src/scripts/importWorkbook.ts <path-to-xlsx>');
    process.exit(1);
  }

  await connectDatabase();
  console.log('Connected to MongoDB. Loading workbook:', filePath);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  console.log('Worksheets found:', wb.worksheets.map((w) => w.name));

  // 1. Seed System Role Definitions
  for (const r of SYSTEM_ROLE_DEFAULTS) {
    await RoleDefinitionModel.updateOne(
      { name: r.name },
      {
        $setOnInsert: {
          name: r.name,
          description: r.description,
          isSystem: true,
          scope: r.scope,
          permissions: r.permissions,
          createdBy: 'system',
          updatedBy: 'system',
        },
      },
      { upsert: true }
    );
  }

  // 2. Import Team Members & Emails from Dropdowns tab
  const defaultHash = await argon2.hash(DEMO_PASSWORD);
  const dropdownSheet = wb.getWorksheet('Dropdowns');
  const sourcesSet = new Set<string>();
  const productsSet = new Set<string>();

  if (dropdownSheet) {
    let userUpserted = 0;
    dropdownSheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const name = cellToString(row.getCell(1).value);
      const email = cellToString(row.getCell(2).value).toLowerCase();
      const source = cellToString(row.getCell(3).value);
      if (source) sourcesSet.add(source);
      if (name && email && email.includes('@')) {
        // Queue upsert below
        userUpserted++;
      }
    });

    for (let r = 2; r <= dropdownSheet.rowCount; r++) {
      const row = dropdownSheet.getRow(r);
      const name = cellToString(row.getCell(1).value);
      const rawEmail = cellToString(row.getCell(2).value).toLowerCase();
      const email = rawEmail.includes('@') ? rawEmail : '';
      if (!name) continue;
      const existingByName = await UserModel.findOne({ name });
      const existingByEmail = email ? await UserModel.findOne({ email }) : null;
      if (existingByName) {
        if (email && !existingByName.email && !existingByEmail) {
          existingByName.email = email;
          await existingByName.save();
        }
      } else if (!existingByEmail) {
        await UserModel.updateOne(
          { name },
          {
            $setOnInsert: {
              name,
              email,
              role: 'Sales',
              region: 'Other / Unspecified',
              businessUnits: [...BUSINESS_UNITS],
              active: true,
              passwordHash: defaultHash,
            },
          },
          { upsert: true }
        );
      }
    }
    console.log('Processed Dropdowns team rows:', userUpserted);
  }

  // Ensure Admin/Marketing/Coordinator/Management accounts exist
  for (const acc of DEMO_ACCOUNTS) {
    await UserModel.updateOne(
      { name: acc.name },
      {
        $setOnInsert: {
          name: acc.name,
          email: acc.email,
          role: acc.role,
          region: acc.region,
          businessUnits: [...BUSINESS_UNITS],
          active: true,
          passwordHash: defaultHash,
        },
      },
      { upsert: true }
    );
  }

  // 3. Import ALL Real Leads from Entry Sheet
  const entrySheet = wb.getWorksheet('Entry Sheet') || wb.worksheets[1];
  if (!entrySheet) {
    throw new Error('Entry Sheet worksheet not found');
  }

  const users = await UserModel.find().lean();
  const userByName = new Map(users.map((u) => [u.name.trim().toLowerCase(), u]));

  const realLeads: any[] = [];
  let seq = 1;

  for (let r = 2; r <= entrySheet.rowCount; r++) {
    const row = entrySheet.getRow(r);
    const vals: string[] = [];
    for (let c = 1; c <= 26; c++) {
      vals.push(cellToString(row.getCell(c).value));
    }

    // Skip completely empty rows
    const receivedDate = normalizeDateString(vals[1]);
    const businessUnit = vals[4];
    const companyName = vals[9] || vals[10] || 'Unspecified Account';
    const subject = vals[14] || vals[15]?.slice(0, 120) || `${vals[8] || 'General'} Enquiry`;

    if (!receivedDate || !BUSINESS_UNITS.includes(businessUnit as any)) {
      continue;
    }

    const enquiryGroup = vals[3] === 'Export' ? 'Export' : 'Domestic';
    const rawSource = vals[5] || 'Direct PWS Email';
    const source = normalizeSource(rawSource);
    const enteredByName = vals[6] || MARKETERS[0];
    const ownerName = vals[7] || '';
    const product = vals[8] || 'CD';
    const contactName = vals[10] || 'Unknown Contact';
    const designation = vals[11] || '';
    const email = (vals[12] || '').replace(/[<>]/g, '').trim().toLowerCase();
    const phone = vals[13] || '';
    const description = vals[15] || '';
    const forwardingRaw = vals[16];
    const forwardingStatus =
      forwardingRaw === 'Rejected'
        ? 'Rejected'
        : forwardingRaw === 'Pending'
          ? 'Pending'
          : ownerName
            ? 'Done'
            : 'Pending';
    const rejectionRemark = vals[17] || '';
    const leadStage = vals[18] || '';
    const closeStatus = ['Closed Won', 'Closed Lost'].includes(vals[19]) ? vals[19] : null;
    const sapEnquiryNo = vals[20] || '';
    const potentialValue = parseAmountINR(vals[21]);
    const stageChangeDate = vals[22] || '';
    const finalOrderValue = parseAmountINR(vals[23]);
    const lossReason = vals[24] || '';
    const lostRemarks = vals[25] || '';

    sourcesSet.add(source);
    productsSet.add(product);

    const ownerDoc = userByName.get(ownerName.trim().toLowerCase());
    const enteredDoc = userByName.get(enteredByName.trim().toLowerCase());

    const leadCode = `L-${String(seq).padStart(4, '0')}`;
    realLeads.push({
      leadCode,
      receivedDate,
      receivedAtUTC: new Date(`${receivedDate}T06:30:00.000Z`),
      enquiryGroup,
      businessUnit,
      source,
      enteredByName,
      enteredById: enteredDoc?._id ?? null,
      ownerName: ownerDoc?.name || ownerName,
      ownerId: ownerDoc?._id ?? null,
      product,
      productBucket: getProductBucket(product),
      companyName,
      normalizedCompanyName: companyName.trim().toLowerCase(),
      contactName,
      designation,
      email: email === 'na' ? '' : email,
      phone: phone.toLowerCase() === 'na' ? '' : phone,
      normalizedPhone: phone.replace(/\D/g, ''),
      subject: subject.slice(0, 300),
      description: description.slice(0, 5000),
      forwardingStatus,
      rejectionRemark,
      leadStage,
      closeStatus,
      sapEnquiryNo,
      potentialValueMinor: inrToMinor(potentialValue),
      stageChangeDate,
      finalOrderValueMinor: inrToMinor(finalOrderValue),
      lossReason,
      lostRemarks,
      region: 'Other / Unspecified',
      country: enquiryGroup === 'Domestic' ? 'India' : '',
      city: '',
      priority: 'Normal',
      isDemoSeed: false,
      sourceBatchId: 'real-workbook-import-v1',
      sourceRowNumber: r,
      rawImportData: { legacySerial: vals[0], originalSource: rawSource },
      createdBy: 'workbook-import',
      updatedBy: 'workbook-import',
    });
    seq++;
  }

  // Replace existing leads in Atlas with the real leads
  await LeadModel.deleteMany({});
  if (realLeads.length > 0) {
    await LeadModel.insertMany(realLeads, { ordered: true });
  }
  console.log(`Imported ${realLeads.length} REAL leads into MongoDB Atlas!`);

  // Update SystemConfig nextLeadSeq and masters (normalize legacy SEO aliases)
  const cfg = await SystemConfigModel.findOne({ key: 'default' });
  if (cfg) {
    cfg.nextLeadSeq = realLeads.length + 1;
    if (!cfg.businessUnits || cfg.businessUnits.length === 0) {
      cfg.businessUnits = [...BUSINESS_UNITS];
    }
    const cleanSources = new Set<string>(
      (cfg.sources || []).map((s) => normalizeSource(s))
    );
    for (const s of sourcesSet) {
      cleanSources.add(normalizeSource(s));
    }
    cfg.sources = Array.from(cleanSources);
    for (const p of productsSet) {
      if (!cfg.products.includes(p)) cfg.products.push(p);
    }
    await cfg.save();
  }

  // 4. Import SF_Dump tab into SfReconciliationRow & Opportunity
  const sfSheet = wb.getWorksheet('SF_Dump');
  if (sfSheet) {
    const sfRows: any[] = [];
    for (let r = 2; r <= sfSheet.rowCount; r++) {
      const row = sfSheet.getRow(r);
      const companyContact = cellToString(row.getCell(1).value);
      const subStage = cellToString(row.getCell(2).value);
      const closeStatus = cellToString(row.getCell(3).value);
      const sapEnquiryNo = cellToString(row.getCell(4).value);
      const potential = parseAmountINR(cellToString(row.getCell(5).value));
      const stageChangeDate = cellToString(row.getCell(6).value);
      const finalOrder = parseAmountINR(cellToString(row.getCell(7).value));
      const lossReason = cellToString(row.getCell(8).value);
      const remarks = cellToString(row.getCell(9).value);
      const company = cellToString(row.getCell(10).value);

      if (!companyContact && !subStage && !sapEnquiryNo && !company) continue;

      sfRows.push({
        batchId: 'SF-REAL-DUMP-V1',
        companyContact,
        subStage,
        closeStatus,
        sapEnquiryNo,
        potentialValueMinor: inrToMinor(potential),
        stageChangeDate,
        finalOrderValueMinor: inrToMinor(finalOrder),
        lossReason,
        remarks,
        businessUnit: company,
        applied: false,
      });

      if (sapEnquiryNo && sapEnquiryNo !== '0') {
        await OpportunityModel.updateOne(
          { externalSystem: 'Salesforce', sapEnquiryNo },
          {
            $set: {
              companyName: company,
              subStage,
              closeStatus,
              potentialValueMinor: inrToMinor(potential),
              finalOrderValueMinor: inrToMinor(finalOrder),
              stageChangeDate,
              lossReason,
              remarks,
              lastSyncedAt: new Date(),
            },
          },
          { upsert: true }
        );
      }
    }
    await SfReconciliationRowModel.deleteMany({});
    if (sfRows.length > 0) {
      await SfReconciliationRowModel.insertMany(sfRows);
    }
    console.log(`Imported ${sfRows.length} REAL SF_Dump rows into MongoDB Atlas!`);
  }

  await disconnectDatabase();
}

runImport().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
