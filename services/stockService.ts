
import { Branch, Product, Stock } from '../types';
import { fbAdd, fbUpdate, fbDelete, fbWriteBatch } from './firebase';
import { sanitizeData } from './utils';
import { serverTimestamp } from 'firebase/firestore';

export const StockService = {
  // --- Branches ---
  addBranch: async (branch: Branch) => {
    const cleanData = sanitizeData(branch);
    if (branch.id) cleanData.id = branch.id;
    return await fbAdd('branches', cleanData);
  },

  editBranch: async (branch: Branch) => {
    const cleanData = sanitizeData(branch);
    return await fbUpdate('branches', branch.id, cleanData);
  },

  deleteBranch: async (id: string) => {
    return await fbDelete('branches', id);
  },

  bulkImportBranches: async (items: Branch[]) => {
    // Generate IDs if missing
    const prepared = items.map(b => ({
        ...b,
        id: b.id || `b-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`
    }));
    return await fbWriteBatch('branches', prepared, 'id');
  },

  // --- Products ---
  addProduct: async (product: Product) => {
    const cleanData = sanitizeData(product);
    // Use code as ID for easy lookup
    cleanData.id = product.code; 
    return await fbAdd('products', cleanData);
  },

  editProduct: async (product: Product) => {
    const cleanData = sanitizeData(product);
    return await fbUpdate('products', product.code, cleanData);
  },

  deleteProduct: async (code: string) => {
    return await fbDelete('products', code);
  },

  bulkImportProducts: async (items: Product[]) => {
    const prepared = items.map(p => ({
        ...p,
        id: p.code // Use code as ID
    }));
    return await fbWriteBatch('products', prepared, 'id');
  },

  // --- Stocks ---
  updateStock: async (branchId: string, productCode: string, quantity: number) => {
    const id = `${branchId}_${productCode}`;
    const data = { branchId, productCode, quantity, id };
    const cleanData = sanitizeData(data);
    // Force ID to be composite for uniqueness
    cleanData.id = id;
    // Add server timestamp for audit
    cleanData.updatedAt = serverTimestamp();
    return await fbAdd('stocks', cleanData); // fbAdd handles setDoc if ID exists
  },

  deleteStock: async (branchId: string, productCode: string) => {
    return await fbDelete('stocks', `${branchId}_${productCode}`);
  },

  bulkImportStock: async (items: Stock[]) => {
    const prepared = items.map(s => ({
        ...s,
        id: `${s.branchId}_${s.productCode}`,
        updatedAt: serverTimestamp() // Add bulk timestamp
    }));
    return await fbWriteBatch('stocks', prepared, 'id');
  },

  // --- Sync Logic ---
  fetchStockFromSheets: async (url: string): Promise<Stock[]> => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Network response was not ok");
    
    const text = await response.text();
    const rows = text.split(/\r?\n/).map(r => r.split(','));
    
    const newStocks: Stock[] = [];

    // Start from index 1 to skip header
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (row.length >= 3) {
        const branchId = row[0]?.trim().replace(/['"]+/g, '');
        const productCode = row[1]?.trim().replace(/['"]+/g, '');
        const quantityStr = row[2]?.trim().replace(/['"]+/g, '');
        
        if (branchId && productCode) {
           const quantity = parseInt(quantityStr) || 0;
           newStocks.push({ branchId, productCode, quantity, id: `${branchId}_${productCode}` });
        }
      }
    }
    return newStocks;
  }
};
