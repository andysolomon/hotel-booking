// Rung 1 seed: two properties, three rooms — just enough to render a list.
Property__c seaside = new Property__c(Name = 'Seaside Inn', City__c = 'Santa Cruz');
Property__c downtown = new Property__c(Name = 'Downtown Lofts', City__c = 'Chicago');
insert new List<Property__c>{ seaside, downtown };

insert new List<Room__c>{
  new Room__c(Name = 'Ocean King 101',  Price_Per_Night__c = 189, Property__c = seaside.Id),
  new Room__c(Name = 'Ocean Queen 102', Price_Per_Night__c = 159, Property__c = seaside.Id),
  new Room__c(Name = 'Loft A',          Price_Per_Night__c = 210, Property__c = downtown.Id)
};
System.debug('Seeded ' + [SELECT COUNT() FROM Property__c] + ' properties, ' +
             [SELECT COUNT() FROM Room__c] + ' rooms');
